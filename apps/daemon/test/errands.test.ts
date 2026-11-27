// The local half handing its cloud half a task in the middle of a conversation, and the answer coming back.
import { describe, expect, it, vi } from "vitest";
import { buildBrief } from "../src/runs/brief.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { eggTools } from "../src/runs/tools.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const base = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const pip = { id: "h_prices", name: "Pip", job: "Keep prices current", kind: "researcher", runs: "cloud+local", schedule: "manual", scope: { read: [], write: [], definition: false, internet: false }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 1000, runsPerDay: 5 }, createdBy: "h_first", why: "A test" } as never;

async function world(cloudRun: { status: string; outcome?: string; answer?: string | null } = { status: "running" }, connected = true, oldWorker = false) {
  const egg = await newEgg();
  (egg.definition.hatchlings as Record<string, unknown>).h_prices = pip;
  const calls: { method: string; path: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    if (oldWorker && path.includes("/runs/")) return new Response("unknown route", { status: 404 });
    calls.push({ method: init.method ?? "GET", path, body: init.body ? JSON.parse(String(init.body)) : null });
    const body = path.endsWith("/run") ? { run: "run_c1" }
      : path.includes("/runs/") ? { id: "run_c1", outcome: null, answer: null, endedAt: null, ...cloudRun }
      : path.endsWith("/state") ? { status: "idle", lastRun: oldWorker && cloudRun.status === "done" ? { id: "run_c1", at: "", outcome: cloudRun.outcome, tokens: 1 } : null }
      : path.endsWith("/inbox") ? { items: [], cursor: 0 } : { ok: true };
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const s = new Services(egg, { driver: new FakeDriver(), settings: base as never, keys: { cloudUrl: connected ? "https://cloud.test" : "", cloudToken: "t" }, fetcher });
  return { egg, s, calls };
}

describe("the local half gives its cloud half work", () => {
  it("has a computer tool only with a computer and a connected cloud", async () => {
    const { s } = await world();
    const names = (h: unknown) => eggTools(s, { id: "run_1", hatchling: h as never, tree: null }).map((t) => t.name);
    expect(names(pip)).toContain("computer");
    expect(names({ ...(pip as object), runs: "local" })).not.toContain("computer");
    const off = await world(undefined, false);
    expect(eggTools(off.s, { id: "run_1", hatchling: pip, tree: null }).map((t) => t.name)).not.toContain("computer");
  });

  it("is told about its two halves, and never that it cannot reach its computer", async () => {
    const { egg } = await world();
    expect(buildBrief(pip, egg.definition, "", true)).toContain("## Your two halves");
    expect(buildBrief(pip, egg.definition, "", false)).not.toContain("## Your two halves");
  });

  it("starts a run in the cloud with the task, one at a time", async () => {
    const { s, calls } = await world();
    const said = await s.errands.send(pip, "Find this week's flour price", "talk_pip");
    expect(said).toMatch(/^Started on your computer/);
    expect(calls.find((c) => c.path === "/h/h_prices/run")!.body.task).toContain("Find this week's flour price");
    expect(await s.errands.send(pip, "Another", "talk_pip")).toMatch(/still on the last thing/);
    s.errands.stop();
  });

  it("waits while the run goes, then pulls what it proposed and the hatchling tells the user in the same conversation", async () => {
    const going = await world({ status: "running" });
    const later = vi.spyOn(going.s.runs, "startWhenFree").mockResolvedValue(null);
    await going.s.errands.send(pip, "Find the flour price", "talk_pip");
    await going.s.errands.check();
    expect(later).not.toHaveBeenCalled();
    going.s.errands.stop();

    const done = await world({ status: "done", outcome: "done: found", answer: "Flour is 1.20 a kilo (example.com)." });
    const turn = vi.spyOn(done.s.runs, "startWhenFree").mockResolvedValue(null);
    await done.s.errands.send(pip, "Find the flour price", "talk_pip");
    await done.s.errands.check();
    expect(done.calls.some((c) => c.path === "/h/h_prices/inbox")).toBe(true);
    expect(turn).toHaveBeenCalledWith(expect.objectContaining({ hatchling: "h_prices", origin: "computer", talk: "talk_pip", request: expect.stringContaining("Flour is 1.20 a kilo") }), expect.any(Number));
    expect(await done.s.errands.send(pip, "Next", "talk_pip")).toMatch(/^Started/);
    done.s.errands.stop();
  });

  it("says why when the computer does not finish", async () => {
    const { s } = await world({ status: "done", outcome: "failed: the agent exited with code 1" });
    const turn = vi.spyOn(s.runs, "startWhenFree").mockResolvedValue(null);
    await s.errands.send(pip, "Find the flour price");
    await s.errands.check();
    expect(turn.mock.calls[0]![0].request).toContain("It did not finish: failed");
  });

  it("reads the answer from the state on a worker deployed before runs could be read", async () => {
    const { s } = await world({ status: "done", outcome: "done: Flour is 1.20 a kilo." }, true, true);
    const turn = vi.spyOn(s.runs, "startWhenFree").mockResolvedValue(null);
    await s.errands.send(pip, "Find the flour price");
    await s.errands.check();
    expect(turn.mock.calls[0]![0].request).toContain("Flour is 1.20 a kilo.");
  });
});

describe("the room knows which computers are at work", () => {
  it("lists a computer from the run the local half starts, with its task as work under way, until its state says it is done", async () => {
    const { roomNow } = await import("../src/hatchlings/room.ts");
    const { s } = await world({ status: "running" });
    const seen: string[][] = [];
    s.egg.stream.subscribe((ev) => { if (ev.type === "computers") seen.push(ev.hatchlings); });
    await s.errands.send(pip, "Find this week's flour price", "talk_pip");
    const room = roomNow(s);
    expect(room.computers.map((c) => c.hatchling)).toEqual(["h_prices"]);
    expect(room.now.find((n) => n.hatchling === "h_prices")?.text).toContain("flour price");
    s.working.saw("h_prices", "idle");
    expect(roomNow(s).computers).toEqual([]);
    expect(seen).toEqual([["h_prices"], []]);
    s.errands.stop();
    s.working.stop();
  });
});
