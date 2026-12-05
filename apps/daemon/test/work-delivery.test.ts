import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { Egg } from "../src/egg.ts";
import { Services } from "../src/services.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { helperLibrary } from "../src/runs/artifacts.ts";
import { readArtifact } from "../src/runs/saved-work.ts";
import { applyOps } from "../src/data/ops.ts";
import { newEgg, first } from "./fixture.ts";

const options = { settings: { egg:"Test", agent:"fake", ears:"local", models:{voice:"",drawer:"",thinker:null,helper:null,judge:"",hear:""}, sandbox:false }, keys:{} } as const;

it("requires the requested reading, links its original bytes and finds the same private artifact after reopening", async () => {
  const egg = await newEgg();
  const driver = new FakeDriver();
  const s = new Services(egg,{...options,driver} as never);
  const reader = {...first(egg), id:"h_reader",kind:"analyst" as const,name:"Reader"};
  await s.bus.arrive(reader,true);
  const foreign = {...reader,id:"h_other",name:"Other"};
  await s.bus.arrive(foreign,true);
  const original = "# Morning reading\n\nThe Star calls for patience today.";
  const task = "Save a private Markdown reading of the Star.";
  const fileStep = (content:string) => ({files:{".make/reading.md":content},calls:[{tool:"file",args:{path:".make/reading.md",show:false}}],say:"The file is ready."});
  const contents = ["# Status\nWork in progress.", "# Shopping list\nMilk.", original, original];
  const states = [];
  let artifact = "";
  for (const [i,content] of contents.entries()) {
    driver.script(fileStep(content));
    s.judge = async (state,qs) => qs[0]?.name === "result" && i !== 2 ? [{type:"choice",name:"result",choice:JSON.parse(state).content.includes("calls for patience")?"verified":"missing",confidence:1}] : null;
    const id = s.steps.queue({hatchling:reader.id,request:task,origin:"chat",talk:s.talks.helper(reader.id)});
    await s.steps.dispatch(id);
    states.push(s.runs.requests.get(id)?.status);
    if (i === 3) artifact = egg.db.get<{id:string}>("SELECT result_id AS id FROM requests WHERE id=?",id)!.id;
  }
  expect(states).toEqual(["open","open","open","done"]);
  expect(readFileSync(join(egg.dir,"files",artifact),"utf8")).toBe(original);
  expect(s.stage.history(s.talks.helper(reader.id)).at(-1)?.attachments?.[0]?.id).toBe(artifact);
  await s.stop(); await egg.close();
  const restored = await Egg.open(egg.dir);
  const fresh = new Services(restored,{...options,driver:new FakeDriver()} as never);
  try {
    // Existing file rows predate the run-origin table.
    restored.db.run("DELETE FROM artifact_origins WHERE file=?",artifact);
    expect((await helperLibrary(fresh,reader.id)).files.some(f=>f.id===artifact)).toBe(true);
    expect(await readArtifact(fresh,reader,artifact)).toContain(original);
    expect(await readArtifact(fresh,foreign,artifact)).toBe("No saved artifact with that ID.");
  } finally { await fresh.stop(); await restored.close(); }
});

it("deduplicates a Singapore occurrence and refuses its stale write after a restart", async () => {
  const egg = await newEgg();
  const s = new Services(egg,{...options,driver:new FakeDriver()} as never);
  const [record] = applyOps(egg.data,{actor:"user",ops:[{op:"record.create",collection:"c_orders",data:{f_name:"Original"}}]}).created;
  const due = new Date().toISOString();
  const id = "due:h_first:morning:" + due;
  const input = {hatchling:"h_first",origin:"schedule" as const,request:"Morning check",zone:"Asia/Singapore",due};
  s.steps.queue(input,undefined,undefined,id);
  applyOps(egg.data,{actor:"user",ops:[{op:"record.update",id:record!,set:{f_name:"Newer edit"}}]});
  await s.stop(); await egg.close();
  const restored = await Egg.open(egg.dir);
  const fresh = new Services(restored,{...options,driver:new FakeDriver()} as never);
  try {
    fresh.steps.queue(input,undefined,undefined,id);
    await fresh.steps.dispatch(id);
    const step = fresh.steps.get(id)!;
    expect(JSON.parse(step.input).zone).toBe("Asia/Singapore");
    expect(restored.db.all("SELECT id FROM work_steps WHERE id=?",id)).toHaveLength(1);
    expect(() => applyOps(restored.data,{actor:"h_first",run:step.run!,ops:[{op:"record.update",id:record!,set:{f_name:"Routine edit"}}]})).toThrow(/after this routine was due/);
  } finally { await fresh.stop(); await restored.close(); }
});

it("replays a queued helper message once and keeps a group attachment with its original recipients", async () => {
  const egg = await newEgg();
  const driver = new FakeDriver();
  const s = new Services(egg,{...options,driver} as never);
  const h = {...first(egg),id:"h_reader",kind:"analyst" as const,name:"Reader"};
  await s.bus.arrive(h,true);
  // Hold one real run at its driver until shutdown.
  driver.drive = async o => new Promise(resolve => o.signal.addEventListener("abort",() => resolve({ok:false,text:"",tokens:0,session:null}),{once:true}));
  void s.runs.start({hatchling:h.id,origin:"action",request:"Busy"});
  const msg = {to:[h.id],text:"Look at today's receipt"};
  const chain = {depth:0,waiting:[]};
  expect(await s.talks.send("h_first",msg,chain,"source-run")).toContain("Queued");
  await s.stop(); await egg.close();
  const restored = await Egg.open(egg.dir);
  const next = new FakeDriver([{say:"Receipt checked."}]);
  const fresh = new Services(restored,{...options,driver:next} as never);
  try {
    const result = await fresh.talks.send("h_first",msg,chain,"source-run");
    expect(result).toContain("Receipt checked.");
    expect(await fresh.talks.send("h_first",msg,chain,"source-run")).toBe(result);
    expect(next.prompts).toHaveLength(1);
    const talk = fresh.talks.between(["h_first",h.id],true);
    const attachment = {id:"file_receipt",name:"receipt.md",mime:"text/markdown",size:7};
    fresh.talks.say(talk,"Check this one",undefined,[attachment]);
    const steps = restored.db.all<{input:string}>("SELECT input FROM work_steps WHERE json_extract(input,'$.request')='Check this one'");
    expect(steps.map(row=>JSON.parse(row.input))).toMatchObject([
      {talk,attachments:[attachment]},{talk,attachments:[attachment]}
    ]);
    expect(fresh.talks.bubbles(talk).some(b=>b.attachments?.[0]?.id===attachment.id)).toBe(true);
  } finally { await fresh.stop(); await restored.close(); }
});

it("resumes verification of a finished run without repeating the work", async () => {
  const egg = await newEgg();
  const firstSession = new Services(egg, {...options, driver: new FakeDriver()} as never);
  const run = "run_verified_after_restart";
  const request = "rq_verified_after_restart";
  const now = new Date().toISOString();
  const task = "What is the order total?";
  egg.db.run("INSERT INTO runs(id,hatchling,request,status,started_at,origin) VALUES(?,?,?,'done',?,'chat')", run, "h_first", task, now);
  firstSession.runs.requests.opened(firstSession.stage.thread, "h_first", task, run, undefined, undefined, undefined, false, undefined, request);
  egg.db.setMeta("checking:" + run, JSON.stringify({status:"done", merged:false, held:false, cancelled:false, said:"The total is $12."}));
  await firstSession.stop();
  await egg.close();
  const reopened = await Egg.open(egg.dir);
  const driver = new FakeDriver();
  const fresh = new Services(reopened, {...options, driver} as never);
  try {
    fresh.resumeInterrupted();
    fresh.resumeInterrupted();
    await expect.poll(() => fresh.runs.requests.get(request)?.status).toBe("done");
    expect(fresh.runs.requests.get(request)?.said).toBe("The total is $12.");
    expect(driver.prompts).toHaveLength(0);
    expect(reopened.db.meta("checking:" + run)).toBeUndefined();
  } finally { await fresh.stop(); await reopened.close(); }
});

it("rechecks the original file on restart and finishes the waiting parent with that file", async () => {
  const egg = await newEgg();
  const task = "Save a private Markdown reading of the Star.";
  const body = "# Morning reading\n\nThe Star calls for patience today.";
  const driver = new FakeDriver([{files:{".make/reading.md":body}, calls:[{tool:"file", args:{path:".make/reading.md",show:false}}], say:"The reading is saved."}]);
  const s = new Services(egg, {...options, driver} as never);
  const parent = "rq_reading";
  let step: string;
  let file: string;
  try {
    s.runs.requests.opened(s.stage.thread, "h_first", task, "original", undefined, undefined, undefined, false, undefined, parent);
    step = s.steps.queue({ hatchling:"h_first", origin:"chat", request:task }, parent);
    s.judge = async () => null;
    await s.steps.dispatch(step);
    expect(s.steps.get(step)?.state).toBe("blocked");
    expect(s.runs.requests.get(step)?.note).toBe("Requested Markdown file unverified");
    file = egg.db.get<{file:string}>("SELECT file FROM artifact_origins WHERE request=?", step)!.file;
  } finally { await s.stop(); await egg.close(); }

  const reopened = await Egg.open(egg.dir);
  const next = new FakeDriver([{ say:"I checked the saved reading." }]);
  const fresh = new Services(reopened, {...options, driver:next} as never);
  try {
    fresh.judge = async (state, qs) => qs[0]?.name === "result" && JSON.parse(state).content === body
      ? [{type:"choice", name:"result", choice:"verified", confidence:1}] : null;
    fresh.resumeInterrupted();
    fresh.resumeInterrupted();
    await expect.poll(() => fresh.runs.requests.get(parent)?.status, {timeout:10000}).toBe("done");
    expect(fresh.steps.get(step!)?.state).toBe("verified");
    expect(reopened.db.get("SELECT result_id FROM requests WHERE id=?", parent)).toEqual({result_id:file!});
    expect(next.prompts).toHaveLength(1);
  } finally { await fresh.stop(); await reopened.close(); }
});
