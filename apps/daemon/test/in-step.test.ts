// Holes found on 2026-11-26 between the two halves, and around them: each test is one that used to fail.
import { type Hatchling, serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { editable } from "../src/cloud/local-half.ts";
import { letGo } from "../src/hatchlings/profile.ts";
import { buildBrief } from "../src/runs/brief.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { hostAllowed, mayFetch, maySearch } from "../src/runs/web.ts";
import { Services } from "../src/services.ts";
import { newEgg, orders, page } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const keeper = {
  id: "h_sales", name: "Pip", kind: "keeper", module: "sales", job: "Look after Sales", runs: "cloud+local", schedule: "manual",
  scope: { read: ["c_orders"], write: ["c_orders"], definition: ["pages", "views"], internet: true },
  routines: [{ id: "r_new", name: "Tidy what is new", do: "Tidy", when: [{ id: "w_records", kind: "records", collections: ["c_orders"] }] }],
  approval: { auto: ["record.update"], ask: [] }, budget: { tokensPerRun: 1000, runsPerDay: 5 }, createdBy: "h_first", why: "A test",
};
const clients = { ...orders, id: "c_clients", name: "Clients", module: "sales" };
const tick = () => new Promise((r) => setTimeout(r, 30));
/** While on, the cloud cannot be reached. */
const offline = { on: false };

async function world() {
  const egg = await newEgg();
  const calls: { method: string; path: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    if (offline.on) throw new Error("offline");
    calls.push({ method: init.method ?? "GET", path, body: init.body ? JSON.parse(String(init.body)) : null });
    const body = path.endsWith("/run") ? { run: "run_c1" } : path.endsWith("/inbox") ? { items: [], cursor: 0 } : { ok: true };
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const s = new Services(egg, { driver: new FakeDriver(), settings: settings as never, keys: { cloudUrl: "https://cloud.test", cloudToken: "t" }, fetcher });
  const modules = [{ id: "sales", name: "Sales", icon: "wallet" }, { id: "home", name: "Home", icon: "home" }];
  await egg.store.userEdit([
    { path: "egg.json", content: serialise({ ...egg.definition.egg, modules }) },
    { path: "collections/c_orders.json", content: serialise({ ...orders, module: "sales" }) },
    { path: "pages/p_home.json", content: serialise({ ...page, module: "sales" }) },
    { path: "pages/p_plants.json", content: serialise({ ...page, id: "p_plants", title: "Plants", module: "home", order: "b" }) },
    { path: "hatchlings/h_sales.json", content: serialise(keeper) },
  ], "Set up");
  await egg.store.flush();
  await tick();
  await s.inStep.flush();
  calls.length = 0;
  return { egg, s, calls, h: () => egg.definition.hatchlings.h_sales! };
}

describe("1. the owner's decision reaches the cloud half", () => {
  it("a declined data change is acknowledged as rejected, with the owner's words", async () => {
    const { s, calls } = await world();
    const p = s.proposals.create({ hatchling: "h_sales", run: "run_x", kind: "data-ops", title: "Merge", why: "Duplicates", payload: { ops: [], inbox: 7 } });
    await s.proposals.decide(p.id, false, "not these");
    await tick();
    expect(calls.find((c) => c.path === "/h/h_sales/ack")!.body.results).toEqual([{ seq: 7, outcome: "rejected", note: "Declined by the owner: not these" }]);
  });
  it("a held page change is found by its run, and an accepted one says so", async () => {
    const { s, calls } = await world();
    const p = s.proposals.create({ hatchling: "h_sales", kind: "data-ops", title: "x", why: "y", payload: { ops: [], run: "run_cloud_sales_12" } });
    await s.inStep.decided(p, true);
    expect(calls.at(-1)!.body.results[0]).toEqual({ seq: 12, outcome: "applied", note: "Accepted by the owner" });
  });
});

describe("2. the cloud half works from the egg as it is", () => {
  it("checks cloud sign-in before sending the digest and starting a run", async () => {
    const { s, calls, h } = await world();
    await s.scheduler.run(h(), "action");
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /h/h_sales/state", "PUT /h/h_sales/digest", "POST /h/h_sales/run"]);
  });
  it("a change to what a half reads sends it the digest once things settle", async () => {
    const { s, calls } = await world();
    s.inStep.changed(["c_other"]);
    await s.inStep.flush();
    expect(calls).toEqual([]);
    s.inStep.changed(["c_orders"]);
    await s.inStep.flush();
    expect(calls.map((c) => c.path)).toEqual(["/h/h_sales/digest"]);
    s.inStep.stop();
  });
});

describe("3. the digest holds what the hatchling may change", () => {
  it("its module's pages, the views of what it reads, and the modules list; not another module's pages", async () => {
    const { egg, h } = await world();
    const files = Object.keys(editable(h(), egg.definition, egg.store.files)).sort();
    expect(files).toEqual(["egg.json", "pages/p_home.json", "views/v_orders_main.json"]);
    expect(Object.keys(editable({ ...h(), scope: { ...h().scope, definition: false } }, egg.definition, egg.store.files))).toEqual([]);
  });
});

describe("4. a keeper's reach follows its module, with the owner's yes", () => {
  it("a new collection in the module raises one card; accepting it widens reading, changing and watching", async () => {
    const { egg, s, h } = await world();
    await egg.store.userEdit([{ path: "collections/c_clients.json", content: serialise(clients) }], "Clients");
    await egg.store.flush();
    await tick();
    const cards = s.proposals.list("waiting").filter((p) => p.kind === "scope");
    expect(cards.map((p) => p.payload)).toEqual([{ collections: ["c_clients"] }]);
    expect(s.keepers.ensure().filter((p) => p.kind === "scope")).toEqual([]);
    await s.proposals.decide(cards[0]!.id, true);
    expect(h().scope.read).toEqual(["c_orders", "c_clients"]);
    expect(h().scope.write).toEqual(["c_orders", "c_clients"]);
    expect((h().routines![0]!.when[0] as { collections: string[] }).collections).toEqual(["c_orders", "c_clients"]);
  });
});

describe("5. a hatchling can be let go, and an undo brings it back", () => {
  it("its file leaves, its computer is stopped and its clock paused, and it is set up again when it returns", async () => {
    const { egg, s, calls } = await world();
    await expect(letGo(s, egg.definition.hatchlings.h_first!)).rejects.toThrow(/stays/);
    await letGo(s, egg.definition.hatchlings.h_sales!);
    await tick();
    expect(egg.definition.hatchlings.h_sales).toBeUndefined();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(expect.arrayContaining(["POST /h/h_sales/stop", "POST /h/h_sales/provision"]));
    const sent = calls.find((c) => c.path === "/h/h_sales/provision")!.body.hatchling as Hatchling;
    expect(sent.routines!.every((r) => r.paused)).toBe(true);
    calls.length = 0;
    await egg.store.undoLastEdit();
    await tick();
    expect(egg.definition.hatchlings.h_sales).toBeDefined();
    const back = calls.find((c) => c.path === "/h/h_sales/provision")!.body.hatchling as Hatchling;
    expect(back.routines!.some((r) => r.paused)).toBe(false);
  });
});

describe("5b. a hatchling let go while the cloud cannot be reached", () => {
  it("has its clock paused there the next time the cloud can be reached, not never", async () => {
    const { egg, s, calls } = await world();
    offline.on = true;
    try { await letGo(s, egg.definition.hatchlings.h_sales!); await tick(); } finally { offline.on = false; }
    expect(calls).toEqual([]);
    await s.inStep.reconcile();
    const sent = calls.find((c) => c.path === "/h/h_sales/provision")!.body.hatchling as Hatchling;
    expect(sent.routines!.every((r) => r.paused)).toBe(true);
    // Told once: it is not told again each time.
    calls.length = 0;
    await s.inStep.reconcile();
    expect(calls.filter((c) => c.path === "/h/h_sales/provision")).toEqual([]);
  });
});

describe("6. a hatchling with internet scope can read the web without a cloud", () => {
  it("the whole web, or only its hosts", () => {
    expect(hostAllowed(true, "https://anything.org/x")).toBe(true);
    expect(hostAllowed(["example.com"], "https://www.example.com/a")).toBe(true);
    expect(hostAllowed(["example.com"], "https://example.org/a")).toBe(false);
    expect(hostAllowed(false, "https://example.com")).toBe(false);
    expect([mayFetch(false), mayFetch([]), mayFetch(["a.com"]), mayFetch(true)]).toEqual([false, false, true, true]);
    expect([maySearch(["a.com"]), maySearch(true)]).toEqual([false, true]);
  });
  it("is told so in its brief, whatever its file says; one with a computer is told to use that instead", async () => {
    const { egg, h } = await world();
    const local = { ...h(), runs: "local" as const };
    expect(buildBrief(local, egg.definition, "", false)).toContain("## The web");
    expect(buildBrief(local, egg.definition, "", false)).toContain("WebSearch");
    // The whole web on this Mac, whatever the file's internet scope (the owner, 2026-11-30).
    expect(buildBrief({ ...local, scope: { ...local.scope, internet: false } }, egg.definition, "", false)).toContain("WebSearch");
    expect(buildBrief({ ...local, scope: { ...local.scope, internet: ["example.com"] } }, egg.definition, "", false)).toContain("## The web");
    expect(buildBrief(h(), egg.definition, "", true)).not.toContain("## The web");
  });
});
