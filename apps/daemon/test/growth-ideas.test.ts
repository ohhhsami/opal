import { growthWork, serialise } from "@egg/schema";
import { describe, expect, it, vi } from "vitest";
import { readIdeas } from "../src/growth/look.ts";
import { subjectsOf } from "../src/growth/signals.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg, orders } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false } as never;
const scout = { id: "h_scout", name: "Evon", job: "Find and compare wholesale suppliers", kind: "analyst", runs: "local", schedule: "manual", scope: { read: [], write: [], definition: false, internet: true }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 30000, runsPerDay: 2 }, createdBy: "h_first", why: "Asked for" };

async function start(driver = new FakeDriver(), helper = true) {
  const egg = await newEgg(false);
  const s = new Services(egg, { driver, settings, keys: {} });
  if (helper) { await egg.store.userEdit([{ path: "hatchlings/h_scout.json", content: serialise(scout) }], "A helper"); await egg.store.flush(); }
  return { egg, s, driver };
}
const open = (paths: { status: string }[]) => paths.filter((p) => p.status === "suggested" || p.status === "approved");

describe("who is reviewed", () => {
  it("an egg with nothing built is not a subject: only its hatchlings are", async () => {
    const { egg, s } = await start();
    expect(subjectsOf(egg.definition).map((x) => x.id)).toEqual(["h_first", "h_scout"]);
    expect((await s.growth.reviewAll("test")).map((g) => g.subject)).toEqual(["h_first", "h_scout"]);
    expect(s.growth.get("egg")).toBeUndefined();
  });

  it("the egg is one again once something is built outside every module", async () => {
    const { egg } = await start();
    await egg.store.userEdit([{ path: "collections/c_orders.json", content: serialise(orders) }], "Orders");
    await egg.store.flush();
    expect(subjectsOf(egg.definition).map((x) => x.id)).toContain("egg");
  });
});

describe("every hatchling has a way to grow", () => {
  it("Opal that has only talked is not said to have done nothing, and is offered a first build", async () => {
    const { s } = await start(undefined, false);
    s.stage.bubble("hatchling", "Hello.", { hatchling: "h_first" });
    const [chief] = await s.growth.reviewAll("test");
    expect(chief!.stage).toBe("hatched");
    expect(chief!.missing.map((m) => m.what)).toEqual(["Nothing is built yet"]);
    expect(open(chief!.paths).map((p) => p.id)).toContain("gp_first_build");
  });

  it("a helper that never ran is offered a first task, which it does itself", async () => {
    const { s, driver } = await start();
    const helper = (await s.growth.reviewAll("test")).find((g) => g.subject === "h_scout")!;
    const first = helper.paths.find((p) => p.id === "gp_first_task")!;
    expect(first).toMatchObject({ status: "suggested", by: "self" });
    expect(helper.paths.some((p) => p.id === "gp_run_now")).toBe(false);
    const schedule = helper.paths.find((p) => p.id === "gp_schedule")!;
    expect(growthWork(schedule, "hatchling")).toMatchObject({
      task: expect.stringContaining(scout.job),
      benefit: expect.stringContaining("by hand"),
      check: expect.stringContaining("active routine"),
    });
    driver.script({ say: "Three suppliers compared." });
    s.growth.grow("h_scout", "gp_first_task");
    expect(s.growth.get("h_scout")!.paths.find((p) => p.id === "gp_first_task")!.status).toBe("approved");
    for (let i = 0; i < 100 && s.growth.get("h_scout")!.paths.some((p) => p.status === "approved"); i++) await new Promise((r) => setTimeout(r, 50));
    const run = s.egg.db.get<{ hatchling: string; request: string; status: string }>("SELECT hatchling, request, status FROM runs ORDER BY started_at DESC LIMIT 1")!;
    expect(run).toMatchObject({ hatchling: "h_scout", status: "done" });
    expect(run.request).toContain("Find and compare wholesale suppliers");
    await new Promise((r) => setTimeout(r, 50));
    // The run finished: the idea is done, and there is still something to grow by.
    const after = s.growth.get("h_scout")!;
    expect(after.paths.find((p) => p.id === "gp_first_task")?.status ?? "built").toBe("built");
    expect(open(after.paths).length).toBeGreaterThan(0);
  });

  it("starts the clicked idea alongside existing work and rejects a second click", async () => {
    const { s, driver } = await start();
    await s.growth.reviewAll("test");
    const active = Promise.withResolvers<void>();
    const entered = Promise.withResolvers<void>();
    const drive = driver.drive.bind(driver);
    vi.spyOn(driver, "drive").mockImplementationOnce(async options => {
      entered.resolve();
      await active.promise;
      return drive(options);
    });
    const other = s.runs.start({ hatchling: scout.id, request: "Existing work", origin: "action" });
    try {
      await entered.promise;
      expect(s.growth.grow(scout.id, "gp_first_task")).toBe(true);
      expect(s.growth.grow(scout.id, "gp_first_task")).toBe(false);
      await vi.waitFor(() => expect(s.growth.get(scout.id)?.paths.find(p => p.id === "gp_first_task")?.status).toBe("built"), { timeout: 10000 });
      expect(s.runs.running(scout.id).map(r => r.request)).toEqual(["Existing work"]);
    } finally { active.resolve(); await other; }
  });

  it("with every rule answered, a helper short of the last stage still has one idea", async () => {
    const { egg, s, driver } = await start();
    await egg.store.userEdit([
      { path: "hatchlings/h_scout.json", content: serialise({ ...scout, routines: [{ id: "r_week", name: "Weekly", do: "Compare suppliers", when: [{ id: "w_week", kind: "time", every: "weekly mon 09:00" }] }] }) },
      { path: "hatchlings/h_scout.notes.md", content: "Prefers local roasters.\n" },
    ], "Taught and scheduled");
    await egg.store.flush();
    driver.script({ say: "Done." });
    await s.runs.start({ hatchling: "h_scout", request: "Compare suppliers", origin: "action" });
    const helper = (await s.growth.reviewAll("test")).find((g) => g.subject === "h_scout")!;
    expect(helper.stage).not.toBe("soaring");
    expect(open(helper.paths).map((p) => p.id)).toEqual(["gp_run_now"]);
    // Done once, it is offered again while the next stage still waits on finished work.
    driver.script({ say: "Done again." });
    s.growth.grow("h_scout", "gp_run_now");
    await vi.waitFor(() => {
      expect(s.egg.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM runs WHERE status = 'done'")!.n).toBeGreaterThanOrEqual(2);
      expect(open(s.growth.get("h_scout")!.paths).map(p => [p.id, p.status])).toEqual([["gp_run_now", "suggested"]]);
    }, { timeout: 10000 });
  });

  it("what a helper left for later is its own idea, not the module's", async () => {
    const { s, driver } = await start();
    driver.script({ calls: [{ tool: "defer", args: { what: "Delivery terms", why: "Prices came first", cost: "small" } }], say: "Compared." });
    await s.runs.start({ hatchling: "h_scout", request: "Compare suppliers", origin: "action" });
    const all = await s.growth.reviewAll("test");
    expect(all.find((g) => g.subject === "h_scout")!.paths.map((p) => p.title)).toContain("Delivery terms");
    expect(all.find((g) => g.subject === "egg")).toBeUndefined();
  });
});

describe("the look that writes ideas", () => {
  const answer = JSON.stringify({ ideas: [
    { subject: "h_scout", title: "Track supplier prices weekly", why: "It compared prices once, on request", unlocks: "See price changes before placing an order.", check: "Finishes counts the completed comparison run.", task: "Check the same suppliers again and note what changed.", by: "self", cost: "small", needs: [] },
    { subject: "h_gone", title: "Not a part", why: "x", task: "x", by: "self" },
    { subject: "h_scout", title: "No task" },
    { subject: "h_scout", title: "Missing evidence", why: "Prices moved", task: "Compare suppliers.", unlocks: "Spot price changes" },
  ] });

  it("reads only what it asked for", () => {
    const ideas = readIdeas(`Here you go: ${answer}`, new Set(["h_scout"]), new Set());
    expect([...ideas.keys()]).toEqual(["h_scout"]);
    expect(ideas.get("h_scout")).toMatchObject([{ id: "gp_x_track_supplier_prices_weekly", unlocks: "See price changes before placing an order.", check: "Finishes counts the completed comparison run.", by: "self", estTokens: 20_000, status: "suggested" }]);
    expect(readIdeas("Nothing to do.", new Set(["h_scout"]), new Set()).size).toBe(0);
  });

  it("writes ideas for a helper that has done something, keeps them at the next review, and does not look again while nothing changed", async () => {
    const { s, driver } = await start();
    // Nothing has done anything yet: no look.
    await s.growth.reviewAll("test");
    expect(driver.looks).toHaveLength(0);
    driver.script({ say: "Compared." });
    driver.ideas.push(answer);
    await s.runs.start({ hatchling: "h_scout", request: "Compare suppliers", origin: "action" });
    const helper = (await s.growth.reviewAll("test")).find((g) => g.subject === "h_scout")!;
    expect(driver.looks.at(-1)).toContain("h_scout Evon (helper)");
    expect(helper.paths.map((p) => p.title)).toContain("Track supplier prices weekly");
    const looks = driver.looks.length;
    const again = (await s.growth.reviewAll("test")).find((g) => g.subject === "h_scout")!;
    expect(driver.looks).toHaveLength(looks);
    expect(again.paths.map((p) => p.title)).toContain("Track supplier prices weekly");
  });
});
