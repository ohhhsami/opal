import { hookSig } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { applyOps } from "../src/data/ops.ts";
import { addWatch, giveComputer, profileOf, removeWatch } from "../src/hatchlings/profile.ts";
import { WATCH_GAP_MS, WATCH_SETTLE_MS } from "../src/hatchlings/scheduler.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg, orders } from "./fixture.ts";
import { serialise } from "@egg/schema";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };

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
  const card = s.proposals.list("waiting").find((p) => p.kind === "stork")!;
  driver.script({ say: "Hello." });
  await s.proposals.decide(card.id, true);
  for (let i = 0; i < 250 && s.runs.running().length; i++) await new Promise((r) => setTimeout(r, 20));
  return { egg, s, driver, calls, h: () => egg.definition.hatchlings.h_health! };
}

describe("a keeper's routine", () => {
  it("says when it runs, what each run does and what wakes it", async () => {
    const { s, h } = await withKeeper();
    const p = await profileOf(s, h());
    expect(p.routine.every).toBe("Every day, 09:00");
    expect(p.routine.next).not.toBeNull();
    expect(p.routine.steps).toContain("Offer one thing that would be better");
    expect(p.routine.steps.some((x) => /Research/.test(x))).toBe(false);
    expect(p.routine.watches).toEqual([{ id: "w_records", kind: "records", text: "Weight change", url: null }]);
    expect(p.computer).toBe("no-cloud");
  });

  it("runs when its records change, once they settle, and not again within the hour", async () => {
    const { egg, s, driver, h } = await withKeeper();
    driver.script({ say: "One duplicate." }, { say: "Nothing." });
    applyOps(egg.data, { actor: "user", ops: [{ op: "record.create", collection: "c_weigh", data: { f_name: "71 kg" } }] });
    const t0 = Date.now();
    expect(await s.scheduler.tick(new Date(t0))).not.toContain(h().id);
    expect(await s.scheduler.tick(new Date(t0 + WATCH_SETTLE_MS + 1000))).toContain(h().id);
    await new Promise((r) => setTimeout(r, 100));
    applyOps(egg.data, { actor: "user", ops: [{ op: "record.create", collection: "c_weigh", data: { f_name: "70 kg" } }] });
    expect(await s.scheduler.tick(new Date(t0 + WATCH_SETTLE_MS * 2 + 2000))).not.toContain(h().id);
    for (let i = 0; i < 250 && s.runs.running().length; i++) await new Promise((r) => setTimeout(r, 20));
    expect(await s.scheduler.tick(new Date(t0 + WATCH_GAP_MS + WATCH_SETTLE_MS * 3))).toContain(h().id);
  });

  it("ignores changes the keeper made itself", async () => {
    const { egg, s, h } = await withKeeper();
    applyOps(egg.data, { actor: h().id, ops: [{ op: "record.create", collection: "c_weigh", data: { f_name: "x" } }] });
    expect(await s.scheduler.tick(new Date(Date.now() + WATCH_SETTLE_MS + 1000))).not.toContain(h().id);
  });
});

describe("a keeper's computer and webhooks", () => {
  it("gets a computer from the owner, then a webhook with its own address", async () => {
    const { s, calls, h } = await withKeeper();
    s.keys = { cloudUrl: "https://cloud.test/", cloudToken: "tok-1" };
    expect((await profileOf(s, h())).computer).toBe("possible");
    await expect(addWatch(s, h(), { kind: "webhook", name: "Scale" })).rejects.toThrow(/cloud/);
    await giveComputer(s, h());
    expect(h().runs).toBe("cloud+local");
    expect(h().scope.internet).toBe(true);
    expect(calls.some((u) => u.endsWith("/h/h_health/provision"))).toBe(true);
    await addWatch(s, h(), { kind: "webhook", name: "Scale" });
    const p = await profileOf(s, h());
    expect(p.routine.steps.some((x) => /Research/.test(x))).toBe(true);
    const hook = p.routine.watches.find((w) => w.kind === "webhook")!;
    expect(hook.text).toBe("Webhook: Scale");
    expect(hook.url).toBe(`https://cloud.test/hook/h_health/${hook.id}/${await hookSig("tok-1", "h_health", hook.id)}`);
    await removeWatch(s, h(), hook.id);
    expect(h().watch?.map((w) => w.kind)).toEqual(["records"]);
  });

  it("shows proposals waiting from it as its work in progress", async () => {
    const { s, h } = await withKeeper();
    s.proposals.create({ hatchling: h().id, kind: "question", title: "Merge two entries?", why: "Same day", payload: {} });
    expect((await profileOf(s, h())).work.waiting.map((p) => p.title)).toEqual(["Merge two entries?"]);
  });
});
