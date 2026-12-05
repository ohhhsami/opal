import { spawnSync } from "node:child_process";
import { expect, it, vi } from "vitest";
import { Egg } from "../src/egg.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, heartbeat: false, sandbox: false, models: {} };
const options = (driver = new FakeDriver()) => ({ driver, settings, keys: {} } as ConstructorParameters<typeof Services>[1]);

// Cut the process at the observer boundary. No shutdown hooks or finally blocks get a turn.
async function cutOff(scenario: string) {
  const egg = await newEgg();
  await egg.close();
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { Egg } from "./apps/daemon/src/egg.ts";
    import { Services } from "./apps/daemon/src/services.ts";
    import { FakeDriver } from "./apps/daemon/src/runs/fake.ts";
    const egg = await Egg.open(process.argv[1]);
    const driver = new FakeDriver([{ say: "Monday." }]);
    const s = new Services(egg, { driver, settings: ${JSON.stringify(settings)}, keys: {} });
    s.judge = async () => null;
    ${scenario}
  `, egg.dir], { encoding: "utf8", timeout: 20000 });
  expect(child.status, child.stderr).toBe(73);
  return Egg.open(egg.dir);
}

it("resumes the saved check after a hard exit at the finished event, without a second run", async () => {
  const egg = await cutOff(`
    egg.stream.subscribe(e => { if (e.type === "run" && e.event.type === "status" && e.event.status === "done") process.exit(73); });
    await s.runs.start({ hatchling: "h_first", request: "What day is it?", origin: "chat" });
  `);
  const driver = new FakeDriver();
  const s = new Services(egg, options(driver));
  try {
    s.judge = async () => null;
    s.resumeInterrupted();
    s.resumeInterrupted();
    await vi.waitFor(() => expect(egg.db.get("SELECT status,said FROM requests")).toEqual({ status: "done", said: "Monday." }));
    expect(driver.prompts).toHaveLength(0);
  } finally { await s.stop(); await egg.close(); }
});

it("replaying a record approval after a hard exit applies it exactly once", async () => {
  const egg = await cutOff(`
    const p = s.proposals.create({ hatchling: "h_first", kind: "data-ops", title: "Add order", why: "Order received",
      payload: { ops: [{ op: "record.create", collection: "c_orders", data: { f_name: "One order" } }] } });
    egg.stream.subscribe(e => { if (e.type === "data") process.exit(73); });
    await s.proposals.decide(p.id, true);
  `);
  const s = new Services(egg, options());
  try {
    const [p] = s.proposals.list();
    expect(p!.status).toBe("accepted");
    expect((await s.proposals.decide(p!.id, true)).status).toBe("accepted");
    expect(egg.db.all("SELECT id FROM records WHERE collection='c_orders'")).toHaveLength(1);
  } finally { await s.stop(); await egg.close(); }
});

it("resumes a goal's pending retry in its original conversation after shutdown", async () => {
  const egg = await newEgg();
  const before = new Services(egg, options(new FakeDriver([{ say: "Still looking." }])));
  before.runs.requests.paceGoal = () => 60_000;
  before.judge = async () => [{ type: "choice", name: "left", choice: "part", confidence: 1 }];
  const thread = before.stage.thread;
  const first = await before.runs.start({ hatchling: "h_first", origin: "chat", goal: true, request: "Find the shop hours." });
  const id = before.runs.requests.ofRun(first!.run.id)!;
  await vi.waitFor(() => expect(before.runs.requests.get(id)?.retryAt).toBeTypeOf("number"));
  before.stage.newThread();
  await before.stop();
  // Time passed while the computer was off.
  egg.db.run("UPDATE requests SET retry_at=0 WHERE id=?", id);
  await egg.close();
  const reopened = await Egg.open(egg.dir);
  const driver = new FakeDriver([{ say: "Open 9 to 5." }]);
  const s = new Services(reopened, options(driver));
  try {
    s.judge = async () => null;
    s.resumeInterrupted();
    s.resumeInterrupted();
    await vi.waitFor(() => expect(s.runs.requests.get(id)?.status).toBe("done"), { timeout: 10000 });
    expect(driver.prompts).toHaveLength(1);
    expect(s.runs.requests.threadOf(id)).toBe(thread);
    const delivered = reopened.db.get<{thread: string}>("SELECT thread FROM stage WHERE kind='bubble' AND json_extract(json,'$.text')='Open 9 to 5.'");
    expect(delivered?.thread).toBe(thread);
  } finally { await s.stop(); await reopened.close(); }
});

it("keeps a shortcut removal open when the helper only promises to do it", async () => {
  const egg = await newEgg();
  const s = new Services(egg, options(new FakeDriver([{ say: "I'll get to that." }])));
  try {
    s.judge = async () => null;
    await s.runs.start({ hatchling: "h_first", origin: "chat", request: "Remove the Home shortcut" });
    expect(s.runs.requests.inView()[0]).toMatchObject({ status: "open", note: "Completion unconfirmed" });
  } finally { await s.stop(); await egg.close(); }
});

it("recovers an older parent left waiting after its last child was verified", async () => {
  const egg = await newEgg();
  const s = new Services(egg, options());
  try {
    const q = s.runs.requests;
    q.opened(s.stage.thread, "h_first", "What day is it?", "old-parent");
    const parent = q.ofRun("old-parent")!;
    const child = s.steps.queue({ hatchling: "h_first", origin: "chat", request: "Read the date." }, parent);
    q.opened(s.stage.thread, "h_first", "Read the date.", "old-child", undefined, undefined, undefined, false, undefined, child);
    egg.db.run("UPDATE requests SET status='done', said='Monday.' WHERE id=?", child);
    egg.db.run("UPDATE work_steps SET state='verified', run='old-child' WHERE id=?", child);
    s.resumeInterrupted();
    s.resumeInterrupted();
    expect(q.get(parent)).toMatchObject({ status: "done", said: "Monday." });
    expect(s.runs.running()).toHaveLength(0);
  } finally { await s.stop(); await egg.close(); }
});

it("keeps an older finished run with missing evidence open for verification", async () => {
  const egg = await newEgg();
  const before = new Services(egg, options());
  const run = "legacy";
  egg.db.run("INSERT INTO runs(id,hatchling,request,status,started_at) VALUES(?,'h_first','Remove the Home shortcut','done',?)", run, new Date().toISOString());
  before.runs.requests.opened(before.stage.thread, "h_first", "Remove the Home shortcut", run);
  const id = before.runs.requests.ofRun(run)!;
  before.runs.requests.reopen(id, "Stopped before it was done");
  egg.db.run("UPDATE requests SET expected='answer' WHERE id=?", id);
  await before.stop();
  const s = new Services(egg, options());
  try {
    // Only replay the check here so its result is observable before a separate review starts.
    s.runs.requests.resumeChecks(async () => null);
    await vi.waitFor(() => expect(s.runs.requests.get(id)).toMatchObject({ status: "open", note: "Completion unconfirmed" }));
    expect(s.runs.list()).toHaveLength(1);
  } finally { await s.stop(); await egg.close(); }
});

it.each([true, false])("reconciles a held request when its approval is answered (%s)", async accept => {
  const egg = await newEgg();
  const s = new Services(egg, options());
  const q = s.runs.requests;
  try {
    s.judge = async () => [{ type: "choice", name: "left", choice: "done", confidence: 1 }];
    const task = "Save the order.";
    egg.db.run("INSERT INTO runs(id,hatchling,request,status,started_at) VALUES('held','h_first',?,'done',?)", task, new Date().toISOString());
    q.opened(s.stage.thread, "h_first", task, "held");
    const p = s.proposals.create({ hatchling: "h_first", run: "held", kind: "data-ops", title: "Add one order", why: task,
      payload: { ops: [{ op: "record.create", collection: "c_orders", data: { f_name: "One order" } }] } });
    await q.ended("held", {status: "done", merged: false, held: false, said: "One order.", cancelled: false}, s.judge);
    const id = q.ofRun("held")!;
    s.resumeInterrupted();
    expect(q.get(id)).toMatchObject({status: "waiting", note: "Waiting for your choice"});
    await s.proposals.decide(p.id, accept);
    await vi.waitFor(() => expect(q.get(id)).toMatchObject(accept ? {status: "done"} : {status: "open", note: "You declined the change"}));
  } finally { await s.stop(); await egg.close(); }
});

it("restores an older goal timer while preserving stopped, stuck and dropped goals", async () => {
  const egg = await newEgg();
  const s = new Services(egg, options());
  const at = new Date().toISOString();
  const cases = [
    ["retry", "open", "Completion unconfirmed"],
    ["stopped", "open", "Stopped before it was done"],
    ["stuck", "open", "Same result three times"],
    ["dropped", "dropped", null],
  ] as const;
  for (const [id, status, note] of cases) {
    egg.db.run("INSERT INTO runs(id,hatchling,request,status,started_at) VALUES(?,'h_first','Find shop hours','done',?)", id, at);
    egg.db.run(`INSERT INTO requests(id,run,at,updated,thread,hatchling,text,goal,status,note,tries)
      VALUES(?,?,?,?,?,'h_first','Find shop hours',1,?,?,?)`, id, id, at, at, s.stage.thread, status, note,
      JSON.stringify([{end:"completion unconfirmed", said:"Still looking."}]));
  }
  await s.stop();
  egg.db.exec("ALTER TABLE requests DROP COLUMN retry_at");
  await egg.close();
  const reopened = await Egg.open(egg.dir);
  try {
    expect(reopened.db.all("SELECT id FROM requests WHERE retry_at IS NOT NULL")).toEqual([{id:"retry"}]);
  } finally { await reopened.close(); }
});
