import { hookSig, type Hatchling, routinesOf } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { applyOps } from "../src/data/ops.ts";
import { giveComputer, profileOf, removeRoutine, saveRoutine } from "../src/hatchlings/profile.ts";
import { WATCH_GAP_MS, WATCH_SETTLE_MS } from "../src/hatchlings/scheduler.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg, orders } from "./fixture.ts";
import { serialise } from "@egg/schema";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };

/** Waits for every run in flight to end, however busy the machine is. */
const settled = async (s: Services) => { while (s.runs.running().length) await Promise.all(s.runs.running().map((r) => s.runs.ended(r.id))); };

async function withKeeper(keys = {}) {
  const egg = await newEgg(false);
  const driver = new FakeDriver();
  const calls: string[] = [];
  const fetcher = (async (url: string) => { calls.push(url); return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } }); }) as typeof fetch;
  const s = new Services(egg, { driver, settings, keys, fetcher });
  await egg.store.userEdit([
    { path: "egg.json", content: serialise({ ...egg.definition.egg, modules: [{ id: "health", name: "Health", icon: "heart" }] }) },
    { path: "collections/c_weigh.json", content: serialise({ ...orders, id: "c_weigh", name: "Weight", module: "health" }) },
  ], "Health");
  await egg.store.flush();
  await new Promise((r) => setTimeout(r, 20));
  const card = s.proposals.list("waiting").find((p) => p.kind === "bus")!;
  driver.script({ say: "Hello." });
  await s.proposals.decide(card.id, true);
  await settled(s);
  return { egg, s, driver, calls, h: () => egg.definition.hatchlings.h_health! };
}

describe("a keeper's routines", () => {
  it("has two from the start: daily care at a time, and tidying what is new when records change", async () => {
    const { s, h } = await withKeeper();
    const p = await profileOf(s, h());
    expect(p.routines.map((r) => r.name)).toEqual(["Daily care", "Tidy what is new"]);
    const [daily, fresh] = p.routines;
    expect(daily!.when.map((t) => t.text)).toEqual(["Every day, 09:00"]);
    expect(daily!.next).not.toBeNull();
    expect(daily!.steps).toContain("Offer one thing that would be better");
    expect(daily!.steps.some((x) => /Research/.test(x))).toBe(false);
    expect(fresh!.when).toEqual([{ id: "w_records", kind: "records", text: "Weight change", url: null }]);
    expect(fresh!.next).toBeNull();
    expect(p.computer).toBe("no-cloud");
  });

  it("runs the records routine when its records change, once they settle, and not again within the hour", async () => {
    const { egg, s, driver, h } = await withKeeper();
    driver.script({ say: "One duplicate." }, { say: "Nothing." });
    applyOps(egg.data, { actor: "user", ops: [{ op: "record.create", collection: "c_weigh", data: { f_name: "71 kg" } }] });
    const t0 = Date.now();
    const key = `${h().id}/r_new`;
    expect(await s.scheduler.tick(new Date(t0))).not.toContain(key);
    expect(await s.scheduler.tick(new Date(t0 + WATCH_SETTLE_MS + 1000))).toContain(key);
    expect(s.runs.list()[0]!.request).toMatch(/^Routine "Tidy what is new"/);
    await new Promise((r) => setTimeout(r, 100));
    applyOps(egg.data, { actor: "user", ops: [{ op: "record.create", collection: "c_weigh", data: { f_name: "70 kg" } }] });
    expect(await s.scheduler.tick(new Date(t0 + WATCH_SETTLE_MS * 2 + 2000))).not.toContain(key);
    await settled(s);
    expect(await s.scheduler.tick(new Date(t0 + WATCH_GAP_MS + WATCH_SETTLE_MS * 3))).toContain(key);
  });

  it("ignores changes the keeper made itself", async () => {
    const { egg, s, h } = await withKeeper();
    applyOps(egg.data, { actor: h().id, ops: [{ op: "record.create", collection: "c_weigh", data: { f_name: "x" } }] });
    expect(await s.scheduler.tick(new Date(Date.now() + WATCH_SETTLE_MS + 1000))).not.toContain(`${h().id}/r_new`);
  });

  it("runs each routine on its own clock, a one-off once, and never two at a time", async () => {
    const { s, driver, h } = await withKeeper();
    driver.script({ say: "Done." }, { say: "Done." }, { say: "Done." });
    const soon = new Date(Date.now() + 2 * 3600_000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const once = `once ${soon.getFullYear()}-${pad(soon.getMonth() + 1)}-${pad(soon.getDate())} ${pad(soon.getHours())}:${pad(soon.getMinutes())}`;
    await saveRoutine(s, h(), { name: "Remind me", do: "Remind me to weigh in", when: [{ kind: "time", every: once }] });
    await saveRoutine(s, h(), { name: "Hourly", do: "Glance", when: [{ kind: "time", every: "hourly" }] });
    const ids = routinesOf(h()).map((r) => r.id);
    expect(ids).toHaveLength(4);
    expect(h().schedule).toBe("manual");
    const later = new Date(soon.getTime() + 60_000);
    const first = await s.scheduler.tick(later);
    // Due together: one starts, the other waits for the run going now.
    expect(first).toHaveLength(1);
    await settled(s);
    await s.scheduler.tick(new Date(later.getTime() + 30_000));
    await settled(s);
    expect(s.egg.db.all<{input: string}>("SELECT input FROM work_steps WHERE state='verified'").map(r => JSON.parse(r.input).request).join(" ")).toMatch(/Remind me to weigh in/);
    expect(s.egg.db.all("SELECT id FROM work_steps WHERE state='verified'")).toHaveLength(2);
    // The one-off does not come back.
    expect(await s.scheduler.tick(new Date(later.getTime() + 2 * 3600_000))).not.toContain(`h_health/${ids[2]}`);
  });

  it("records one skipped occurrence and its reason for a paused routine", async () => {
    const {s,h} = await withKeeper();
    const helper = await saveRoutine(s,h(),{name:"Paused check",do:"Review the log",when:[{kind:"time",every:"hourly"}],paused:true});
    const routine = routinesOf(helper).find(r => r.name === "Paused check")!;
    const now = new Date();
    s.egg.db.setMeta("lastrun:" + helper.id + ":" + routine.id, new Date(now.getTime() - 65 * 60_000).toISOString());
    await s.scheduler.tick(now);
    await s.scheduler.tick(now);
    expect(s.egg.db.all("SELECT state,result FROM work_steps WHERE id LIKE ?", "due:" + helper.id + ":" + routine.id + ":%"))
      .toEqual([{state:"skipped",result:"Paused"}]);
    await s.stop();
  });

  it("refuses a routine that says nothing, and removes one by id", async () => {
    const { s, h } = await withKeeper();
    await expect(saveRoutine(s, h(), { name: "x", do: " ", when: [] })).rejects.toThrow(/what it does/);
    await expect(saveRoutine(s, h(), { name: "x", do: "y", when: [{ kind: "time", every: "daily 9" }] })).rejects.toThrow();
    await removeRoutine(s, h(), "r_new");
    expect(routinesOf(h()).map((r) => r.id)).toEqual(["r_daily"]);
  });

  it("reads a hatchling file from before routines as one routine", () => {
    const old = { ...h0, schedule: "weekly mon 09:00", watch: [{ id: "w_x", kind: "records", collections: ["c_weigh"] }] } as Hatchling;
    const [r] = routinesOf(old);
    expect(r!.id).toBe("r_main");
    expect(r!.when.map((t) => t.kind)).toEqual(["time", "records"]);
  });
});

const h0 = { id: "h_old", name: null, job: "Tidy", kind: "tidier", runs: "local", schedule: "manual", scope: { read: [], write: [], definition: false, internet: false }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 1, runsPerDay: 1 }, createdBy: "h_first", why: "x" };

describe("a keeper's computer and webhooks", () => {
  it("gets a computer from the owner, then a webhook routine with its own address", async () => {
    const { s, calls, h } = await withKeeper();
    s.keys = { cloudUrl: "https://cloud.test/", cloudToken: "tok-1" };
    expect((await profileOf(s, h())).computer).toBe("possible");
    await expect(saveRoutine(s, h(), { name: "Scale", do: "Log the weight", when: [{ kind: "webhook", name: "Scale" }] })).rejects.toThrow(/cloud/);
    await giveComputer(s, h());
    expect(h().runs).toBe("cloud+local");
    expect(h().scope.internet).toBe(true);
    expect(calls.some((u) => u.endsWith("/h/h_health/provision"))).toBe(true);
    await saveRoutine(s, h(), { name: "Scale", do: "Log the weight", when: [{ kind: "webhook", name: "Scale" }] });
    const p = await profileOf(s, h());
    const hook = p.routines.find((r) => r.name === "Scale")!.when[0]!;
    expect(hook.text).toBe("Webhook: Scale");
    expect(hook.url).toBe(`https://cloud.test/hook/h_health/${hook.id}/${await hookSig("tok-1", "h_health", hook.id)}`);
    // Changing the routine keeps the webhook's id, so its address does not change.
    const r = routinesOf(h()).find((x) => x.name === "Scale")!;
    await saveRoutine(s, h(), { id: r.id, name: "Scale", do: "Log it", when: [{ id: hook.id, kind: "webhook", name: "Scale" }] });
    expect(routinesOf(h()).find((x) => x.id === r.id)!.when[0]!.id).toBe(hook.id);
  });

  it("shows proposals waiting from it as its work in progress", async () => {
    const { s, h } = await withKeeper();
    s.proposals.create({ hatchling: h().id, kind: "question", title: "Merge two entries?", why: "Same day", payload: {} });
    expect((await profileOf(s, h())).work.waiting.map((p) => p.title)).toEqual(["Merge two entries?"]);
  });
});
