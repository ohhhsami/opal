import { serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { PASS_MS, Polish, request } from "../src/polish/polish.ts";
import { readTasks } from "../src/polish/look.ts";
import type { Shooter } from "../src/polish/shoot.ts";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import type { Outcome, StartInput } from "../src/runs/runner.ts";
import { eggTools } from "../src/runs/tools.ts";
import { Services } from "../src/services.ts";
import { first, newEgg, page } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "live" as const, speaks: false, speakVoice: "", models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "", speak: "" }, sandbox: false, delegateOnly: true };

/** A model that answers `reply`, and keeps every call. */
class Looker implements AgentDriver {
  readonly name = "claude";
  calls: DriveOptions[] = [];
  reply: string;
  constructor(reply: string) { this.reply = reply; }
  async available() { return { ok: true, detail: "scripted" }; }
  async drive(o: DriveOptions): Promise<DriveResult> {
    this.calls.push(o);
    return { ok: true, text: this.reply, tokens: 40, usage: [{ model: "opus", input: 30, output: 10, cacheRead: 0, cacheWrite: 0, billed: "plan" }] };
  }
}

const ONE = JSON.stringify({ tasks: [
  { page: "p_home", title: "Orders as a board", why: "Statuses in a long table", task: "Show the orders view as a board grouped by status." },
  { page: "p_gone", title: "Nothing", why: "", task: "A page not looked at." },
] });

async function setup(reply = ONE) {
  const egg = await newEgg();
  const driver = new Looker(reply);
  const s = new Services(egg, { driver, settings, keys: {} });
  const shots: string[][] = [];
  const shooter: Shooter = async (base, pages, dir) => { shots.push(pages); return new Map(pages.map((p) => [p, `${dir}/${p}.png`])); };
  const polish = new Polish(s, { shooter, base: "http://127.0.0.1:1" });
  const started: StartInput[] = [];
  let outcome: (i: StartInput) => Outcome | null = (i) => ({ run: { id: "run_1", status: "done" } as Outcome["run"], text: "", merged: !!i });
  s.runs.start = async (i: StartInput) => { started.push(i); return outcome(i); };
  return { s, egg, driver, polish, shots, started, answer: (f: typeof outcome) => { outcome = f; } };
}
const later = (t: Date, ms: number) => new Date(t.getTime() + ms);

describe("the polish pass", () => {
  it("reads only tasks for pages it looked at, a few per page", () => {
    const many = JSON.stringify({ tasks: Array.from({ length: 5 }, (_, i) => ({ page: "p_a", title: `Fix ${i}`, why: "x", task: "Do it." })) });
    expect(readTasks(many, new Set(["p_a"]))).toHaveLength(3);
    expect(readTasks(ONE, new Set(["p_home"])).map((t) => t.page)).toEqual(["p_home"]);
    expect(readTasks("not json", new Set(["p_home"]))).toEqual([]);
  });

  it("waits its time, pictures the pages, and the look reads them with no tools of Egg's and writes nothing", async () => {
    const { polish, driver, shots } = await setup();
    const t0 = new Date();
    expect(polish.due(t0)).toBe(false);
    expect(polish.due(later(t0, PASS_MS - 1000))).toBe(false);
    expect(polish.due(later(t0, PASS_MS + 1000))).toBe(true);
    const tasks = await polish.pass(later(t0, PASS_MS + 1000));
    expect(shots).toEqual([["p_home"]]);
    expect(driver.calls[0]).toMatchObject({ tools: [], writes: false, network: [], resume: null });
    expect(driver.calls[0]!.prompt).toContain("p_home \"Orders\"");
    expect(driver.calls[0]!.prompt).toContain("Picture: ./p_home.png");
    expect(driver.calls[0]!.prompt).toContain("orders CollectionView (table of Orders, 0 records)");
    expect(tasks.map((t) => [t.page, t.title, t.status])).toEqual([["p_home", "Orders as a board", "open"]]);
    // Tasks waiting: no new look until they are worked.
    expect(polish.due(later(t0, 2 * PASS_MS + 1000))).toBe(false);
  });

  it("does not picture a page again until it changes", async () => {
    const { polish, egg, shots } = await setup(`{"tasks": []}`);
    const t = new Date();
    await polish.pass(t);
    await polish.pass(later(t, PASS_MS));
    expect(shots).toEqual([["p_home"]]);
    await egg.store.userEdit([{ path: "pages/p_home.json", content: serialise({ ...page, title: "All orders" }) }], "Rename");
    await egg.store.flush();
    await polish.pass(later(t, 2 * PASS_MS));
    expect(shots).toEqual([["p_home"], ["p_home"]]);
  });

  it("looks again next time at pages whose look failed", async () => {
    const { polish, driver, shots } = await setup();
    driver.drive = async (o) => { driver.calls.push(o); return { ok: false, text: "", tokens: 0 }; };
    const t = new Date();
    expect(await polish.pass(t)).toEqual([]);
    await polish.pass(later(t, PASS_MS));
    expect(shots).toEqual([["p_home"], ["p_home"]]);
  });

  it("works a page's tasks as one quiet run of Chief that builds, and marks them done", async () => {
    const { polish, started } = await setup();
    await polish.pass(new Date());
    expect(polish.workDue()).toBe(true);
    const done = await polish.work();
    expect(started).toHaveLength(1);
    expect(started[0]).toMatchObject({ hatchling: "h_first", silent: true, builds: true, memory: "polish", origin: "schedule" });
    expect(started[0]!.request).toContain("pages/p_home.json");
    expect(started[0]!.request).toContain("Orders as a board");
    expect(done.map((t) => t.status)).toEqual(["done"]);
    expect(polish.workDue()).toBe(false);
  });

  it("tries a failed page once more, then gives it up; a busy Chief only delays it", async () => {
    const { polish, answer } = await setup();
    await polish.pass(new Date());
    answer(() => null);
    expect((await polish.work()).map((t) => t.status)).toEqual(["open"]);
    answer(() => ({ run: { id: "run_2", status: "failed" } as Outcome["run"], text: "", merged: false }));
    expect((await polish.work()).map((t) => t.status)).toEqual(["open"]);
    expect((await polish.work()).map((t) => t.status)).toEqual(["failed"]);
    expect(polish.workDue()).toBe(false);
  });

  it("stays off when the owner turns it off", async () => {
    const { s, polish } = await setup();
    s.settings.polish = false;
    const t = new Date();
    polish.due(t);
    expect(polish.due(later(t, PASS_MS + 1000))).toBe(false);
  });

  it("lets Chief build in a polish run even when it only delegates", async () => {
    const { s, egg } = await setup();
    const names = (builds: boolean) => eggTools(s, { id: "run_x", hatchling: first(egg), tree: null, origin: "schedule", builds }).map((t) => t.name);
    expect(names(false)).not.toContain("ops");
    expect(names(true)).toContain("ops");
  });

  it("asks for nothing to be shown", () => {
    const r = request("Orders", "p_home", [{ title: "Tidy", task: "Do it." }]);
    expect(r).toContain("Place no card, ask nothing, offer nothing");
  });
});
