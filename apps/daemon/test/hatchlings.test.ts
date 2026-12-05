import { describe, expect, it } from "vitest";
import { applyOps } from "../src/data/ops.ts";
import { recordsOf } from "../src/data/records.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg, orders, page, view } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const start = async (driver: FakeDriver, seed = false, fetcher?: typeof fetch, keys = {}) => { const egg = await newEgg(seed); return { egg, s: new Services(egg, { driver, settings, keys, fetcher }) }; };

const tidier = { id: "h_tidy", name: null, job: "Keep orders tidy", kind: "tidier", runs: "local", schedule: "manual", scope: { read: ["c_orders"], write: ["c_orders"], definition: false, internet: false }, approval: { auto: ["record.update"], ask: ["record.delete"] }, budget: { tokensPerRun: 30000, runsPerDay: 2 }, createdBy: "h_first", why: "Duplicates creep in" };

describe("Opal", () => {
  it("builds from an empty egg, is sent back by the gate, fixes its work and speaks in bubbles", async () => {
    const driver = new FakeDriver([
      { files: { "collections/c_orders.json": orders, "views/v_orders_main.json": view, "pages/p_home.json": { ...page, components: [...page.components.slice(0, 1), { id: "stats", component: "StatRow", children: ["s_open"] }, { id: "s_open", component: "Stat", label: "This page shows all of your open orders", value: { "@path": "/data/open" } }, ...page.components.slice(3)] } },
        calls: [{ tool: "defer", args: { what: "Invoices", why: "Not asked for yet", cost: "medium" } }], say: "Built." },
      { files: { "pages/p_home.json": page }, say: "Your orders are ready. Add one with a single line." },
    ]);
    const { egg, s } = await start(driver);
    const outcome = await s.runs.start({ hatchling: "h_first", request: "help me track my orders", origin: "chat" });
    expect(outcome?.run.status).toBe("done");
    expect(outcome?.merged).toBe(true);
    expect(driver.prompts[1]).toContain("word-budget");
    expect(Object.keys(egg.definition.pages)).toEqual(["p_home"]);
    expect(egg.definition.deferred[outcome!.run.id]).toBeDefined();
    const bubbles = s.stage.snapshot().bubbles.map((b) => b.text);
    expect(bubbles).toEqual(["Your orders are ready.", "Add one with a single line."]);
    const log = await egg.git.run(["log", "-1", "--format=%B"]);
    expect(log).toContain("Request: help me track my orders");
    await new Promise((r) => setTimeout(r, 50));
    const growth = s.growth.get("egg");
    expect(growth?.stage).toBe("hatched");
    expect(growth?.paths.map((p) => p.title)).toContain("Invoices");
  });

  it("gives up after three retries without touching the app", async () => {
    const bad = { files: { "pages/p_x.json": { id: "p_x", title: "X", components: [{ id: "root", component: "Nope" }] } } };
    const { egg, s } = await start(new FakeDriver([bad, bad, bad, bad]), true);
    const outcome = await s.runs.start({ hatchling: "h_first", request: "x", origin: "chat" });
    expect(outcome?.run.status).toBe("failed");
    expect(egg.definition.pages.p_x).toBeUndefined();
  });

  it("stops a run that goes over its token budget", async () => {
    const driver = new FakeDriver([{ say: "long", tokens: 9_999_999 }]);
    const egg = await newEgg(true);
    const s = new Services(egg, { driver, settings: { ...settings, budget: true }, keys: {} });
    const outcome = await s.runs.start({ hatchling: "h_first", request: "x", origin: "chat" });
    expect(outcome?.run.status).toBe("over-budget");
  });
});

describe("the bus and proposals", () => {
  it("announces the bus before the room can display the new helper", async () => {
    const { egg, s } = await start(new FakeDriver(), true);
    const since = egg.stream.head;
    await s.bus.arrive({ ...tidier, name: "Pip" }, true);
    const events = egg.stream.since(since).filter(e => e.type === "arrival" || e.type === "definition");
    expect(events.map(e => e.type)).toEqual(["arrival", "definition"]);
    expect(events[0]).toMatchObject({ hatchling: "h_tidy" });
  });

  it("brings a tidier only after approval, and holds its deletes as a preview", async () => {
    const driver = new FakeDriver([{ calls: [{ tool: "bus", args: { hatchling: tidier, topics: ["Sales Log", "Purchase Log", "Fulfilment"] } }], say: "A tidier could help." }]);
    const { egg, s } = await start(driver, true);
    applyOps(egg.data, { actor: "user", ops: [{ op: "record.create", collection: "c_orders", id: "r_a", data: { f_name: "Chairs" } }, { op: "record.create", collection: "c_orders", id: "r_b", data: { f_name: "chairs" } }] });
    await s.runs.start({ hatchling: "h_first", request: "keep it tidy", origin: "chat" });
    const [arrival] = s.proposals.list("waiting");
    expect(arrival?.kind).toBe("bus");
    expect(egg.definition.hatchlings.h_tidy).toBeUndefined();

    driver.script({ say: "I am here." }, { calls: [{ tool: "ops", args: { reason: "Merge 2 records for Chairs", ops: [{ op: "record.delete", id: "r_b" }] } }], say: "One duplicate found." });
    await s.proposals.decide(arrival!.id, true);
    // The bus named it: a made name, the one its card showed.
    const name = egg.definition.hatchlings.h_tidy?.name;
    expect(name).toMatch(/^(Salo|Pulo|Ful)[a-z]+$/);
    expect(arrival!.title).toBe(`${name} would like to join`);
    // Its introduction run goes first, and closes its own working folder: every hatchling here may edit.
    for (let i = 0; i < 100 && !(await s.runs.start({ hatchling: "h_tidy", request: "Tidy now.", origin: "action" })); i++) await new Promise((r) => setTimeout(r, 100));
    const merge = s.proposals.list("waiting").find((p) => p.kind === "data-ops");
    expect(merge?.title).toBe("Merge 2 records for Chairs");
    expect(recordsOf(egg.db, "c_orders")).toHaveLength(2);
    await s.proposals.decide(merge!.id, true);
    expect(recordsOf(egg.db, "c_orders")).toHaveLength(1);
    expect(s.growth.get("h_tidy") ?? (await s.growth.reviewAll("test")).find((g) => g.subject === "h_tidy")).toBeDefined();
  });

  it("a newcomer accepted while the build that makes its collection is still going arrives once it lands", async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    const driver = new FakeDriver([{ files: { "collections/c_orders.json": orders }, calls: [{ tool: "bus", args: { hatchling: tidier } }], say: "Orders, and a tidier." }]);
    const drive = driver.drive.bind(driver);
    driver.drive = async (o) => { const r = await drive(o); await held; return r; };
    const { egg, s } = await start(driver);
    s.bus.rng = () => 0;
    const run = s.runs.start({ hatchling: "h_first", request: "track my orders", origin: "chat" });
    let arrival;
    while (!(arrival = s.proposals.list("waiting").find((p) => p.kind === "bus"))) await new Promise((r) => setTimeout(r, 10));
    expect(egg.definition.collections.c_orders).toBeUndefined();
    expect((await s.proposals.decide(arrival.id, true)).status).toBe("accepted");
    const other = s.bus.request({ ...tidier, id: "h_look", kind: "analyst" }, egg.definition.hatchlings.h_first!);
    expect(other.title).not.toBe(arrival.title);
    release();
    expect((await run)?.merged).toBe(true);
    await new Promise((r) => setTimeout(r, 50));
    expect(egg.definition.hatchlings.h_tidy?.name).toBe(arrival.title.replace(" would like to join", ""));
    expect(s.proposals.get(arrival.id)?.status).toBe("accepted");
  });

  it("refuses a newcomer with wider reach or a duplicate job", async () => {
    const { egg, s } = await start(new FakeDriver(), true);
    const first = egg.definition.hatchlings.h_first!;
    expect(() => s.bus.request({ ...tidier, scope: { ...tidier.scope, definition: ["rules"] } }, first)).toThrow(/wider/);
    s.bus.request(tidier, first);
    await s.bus.arrive({ ...tidier, name: "Pip" });
    expect(() => s.bus.request({ ...tidier, id: "h_tidy2" }, first)).toThrow(/already does/);
  });

  it("names each newcomer itself, new each time, and keeps a name only when the owner asked for it", async () => {
    const { egg, s } = await start(new FakeDriver(), true);
    const first = egg.definition.hatchlings.h_first!;
    const named = (file: object, said?: string) => (s.bus.request(file, first, undefined, said).payload as { hatchling: { name: string } }).hatchling.name;
    const analyst = { ...tidier, id: "h_look", kind: "analyst", job: "Study the orders" };
    const researcher = { ...tidier, id: "h_find", kind: "researcher", job: "Find suppliers" };
    // Chance that keeps giving the same numbers still never gives two newcomers one name.
    s.bus.rng = () => 0.42;
    const a = named(tidier);
    const b = named({ ...analyst, name: "Pip" }, "someone to study my orders");
    expect(a).toMatch(/^Ord[a-z]+$/);
    expect(b).toMatch(/^Ord[a-z]+$/);
    expect(b).not.toBe("Pip");
    expect(b.toLowerCase()).not.toBe(a.toLowerCase());
    expect(named({ ...researcher, name: "Biscuit" }, "Bring a researcher and call it Biscuit")).toBe("Biscuit");
    // Another egg, other numbers: another name.
    const other = await start(new FakeDriver(), true);
    other.s.bus.rng = () => 0.77;
    expect((other.s.bus.request(tidier, other.egg.definition.hatchlings.h_first!).payload as { hatchling: { name: string } }).hatchling.name).not.toBe(a);
  });

  it("remembers a declined growth path and the comment that came with it", async () => {
    const { s } = await start(new FakeDriver([{ files: {}, calls: [{ tool: "defer", args: { what: "Invoices", why: "Later", cost: "small" } }] }]), true);
    await s.runs.start({ hatchling: "h_first", request: "x", origin: "chat" });
    await s.growth.reviewAll("test");
    s.growth.decline("egg", "gp_invoices", "I bill elsewhere");
    const again = (await s.growth.reviewAll("test")).find((g) => g.subject === "egg")!;
    expect(again.paths.find((p) => p.id === "gp_invoices")?.status).toBe("declined");
    expect(s.growth.commentsFor()).toContain("I bill elsewhere");
  });
});

describe("the local half of a cloud hatchling", () => {
  it("applies safe proposals, holds risky ones, returns stale ones and never applies twice", async () => {
    const researcher = { ...tidier, id: "h_prices", kind: "researcher", runs: "cloud+local", job: "Keep totals current", scope: { read: ["c_orders.f_name", "c_orders.f_total"], write: ["c_orders.f_total"], definition: false, internet: true } };
    const item = (seq: number, payload: unknown, extra = {}) => ({ seq, key: `key-${seq}-abcdef`, hatchling: "h_prices", run: "run_c1", at: new Date().toISOString(), baseCommit: null, kind: "data-ops", risk: "auto", payload, why: "Price changed", sources: ["https://example.com/p"], ...extra });
    const acks: unknown[] = [];
    let digest: { extract: Record<string, Record<string, unknown>[]> } | null = null;
    const inbox = [
      item(1, { ops: [{ op: "record.update", id: "r_a", set: { f_total: 99 } }] }),
      item(2, { ops: [{ op: "record.create", collection: "c_orders", data: { f_total: 5 } }] }),
      item(3, { ops: [{ op: "record.update", id: "r_a", set: { f_gone: 1 } }] }, { baseCommit: "0000000" }),
      item(4, { ops: [{ op: "record.update", id: "r_a", set: { f_name: "hacked" } }] }),
    ];
    const fetcher = (async (url: string, init?: RequestInit) => {
      const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
      if (url.includes("/inbox")) return json({ items: inbox.filter((i) => i.seq > Number(new URL(url).searchParams.get("after"))), cursor: 4 });
      if (url.endsWith("/ack")) { acks.push(JSON.parse(String(init!.body))); return json({}); }
      if (url.endsWith("/digest")) { digest = JSON.parse(String(init!.body)); return json({}); }
      return json({});
    }) as typeof fetch;
    const { egg, s } = await start(new FakeDriver(), true, fetcher, { cloudUrl: "https://cloud.test", cloudToken: "t" });
    applyOps(egg.data, { actor: "user", ops: [{ op: "record.create", collection: "c_orders", id: "r_a", data: { f_name: "Chairs", f_total: 10, f_contact: "secret" } }] });
    await s.bus.arrive({ ...researcher, name: "Wren" });
    const results = await s.cloud.pull(egg.definition.hatchlings.h_prices!);
    expect(results.map((r) => r.outcome)).toEqual(["applied", "held", "stale", "rejected"]);
    expect(recordsOf(egg.db, "c_orders")[0]!.data).toMatchObject({ f_total: 99, f_name: "Chairs" });
    expect(digest!.extract.c_orders![0]).toEqual({ id: "r_a", updatedAt: expect.any(String), f_name: "Chairs", f_total: 99 });
    expect(await s.cloud.pull(egg.definition.hatchlings.h_prices!)).toEqual([]);
    expect(acks).toHaveLength(1);
  });
  it("tells the page what a cloud computer is waiting on, once per change", async () => {
    let status = "waiting-approval";
    let asks = 0;
    const waiting = { id: "ap_1", at: new Date().toISOString(), run: "r1", action: "Send an email", detail: "To the supplier", expiresAt: new Date(Date.now() + 600_000).toISOString(), status: "waiting" };
    const fetcher = (async (url: string) => {
      const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
      if (url.includes("/inbox")) return json({ items: [], cursor: 0 });
      if (url.endsWith("/state")) return json({ status, budget: { tokensToday: 0 } });
      if (url.endsWith("/approvals")) { asks++; return json({ approvals: [waiting, { ...waiting, id: "ap_0", status: "once" }] }); }
      return json({});
    }) as typeof fetch;
    const { egg, s } = await start(new FakeDriver(), true, fetcher, { cloudUrl: "https://cloud.test", cloudToken: "t" });
    await s.bus.arrive({ ...tidier, id: "h_prices", kind: "researcher", runs: "cloud+local", job: "Keep totals current", scope: { read: ["c_orders.f_name"], write: [], definition: false, internet: true }, name: "Wren" } as never);
    const seen: unknown[] = [];
    egg.stream.subscribe((e) => { if (e.type === "approvals") seen.push(e.approvals.map((a) => a.id)); });
    await s.cloud.pullAll();
    await s.cloud.pullAll();
    expect(seen).toEqual([["ap_1"]]);
    expect(s.cloud.approvals).toMatchObject({ h_prices: [{ id: "ap_1" }] });
    status = "idle";
    await s.cloud.pullAll();
    expect(seen).toEqual([["ap_1"], []]);
    expect(s.cloud.approvals).toEqual({});
    // A state that says nothing waits costs no second call.
    expect(asks).toBe(2);
  });
});

describe("hatching", () => {
  it("a hatchling stops being an egg the first time it says something", async () => {
    const { s: services } = await start(new FakeDriver());
    expect(services.growth.get("h_first")).toBeUndefined();
    services.stage.bubble("user", "hello");
    expect(services.growth.get("h_first")).toBeUndefined();
    services.stage.bubble("hatchling", "Hello.", { hatchling: "h_first" });
    await new Promise((r) => setTimeout(r, 50));
    expect(services.growth.get("h_first")?.stage).toBe("hatched");
  });
});

describe("threads", () => {
  it("each conversation keeps its own bubbles and canvas", async () => {
    const { s } = await start(new FakeDriver());
    const first = s.stage.thread;
    s.stage.bubble("user", "Help me plan my week");
    s.stage.card({ kind: "note", content: { text: "One" } });
    // A new thread is empty. Asking again while it is still empty does not make another.
    const after = s.stage.newThread();
    const second = s.stage.thread;
    expect(second).not.toBe(first);
    expect(s.stage.newThread().length).toBe(after.length);
    expect(s.stage.snapshot()).toMatchObject({ thread: second, bubbles: [], cards: [] });
    s.stage.bubble("user", "Something else");
    expect(s.stage.threads().map((t) => t.title)).toEqual(["Something else", "Help me plan my week"]);
    // Going back brings back what was there.
    s.stage.openThread(first);
    expect(s.stage.snapshot().bubbles.map((b) => b.text)).toEqual(["Help me plan my week"]);
    expect(s.stage.snapshot().cards.length).toBe(1);
    // Removing the one you are in moves you to another.
    s.stage.removeThread(first);
    expect(s.stage.thread).toBe(second);
    expect(s.stage.threads().length).toBe(1);
  });

  it("keeps what the owner drew and where they put a card, per conversation, until the canvas is cleared", async () => {
    const { s } = await start(new FakeDriver());
    const line = s.stage.ink({ colour: "blue", width: 3, points: [0, 0, 10.04, 20, 30, 40] });
    s.stage.card({ id: "card_mine", kind: "note", content: { text: "" }, at: { x: 120, y: -40 } });
    expect(s.stage.snapshot().ink).toEqual([{ ...line, points: [0, 0, 10, 20, 30, 40] }]);
    expect(s.stage.snapshot().cards[0]?.at).toEqual({ x: 120, y: -40 });
    // A changed card keeps its place in order.
    s.stage.card({ id: "card_later", kind: "note", content: { text: "Later" } });
    s.stage.card({ id: "card_mine", kind: "note", content: { text: "Edited" }, at: { x: 120, y: -40 } });
    expect(s.stage.snapshot().cards.map((c) => c.id)).toEqual(["card_mine", "card_later"]);
    expect(() => s.stage.ink({ colour: "grey", width: 3, points: [0, 0] })).toThrow();
    s.stage.newThread();
    expect(s.stage.snapshot().ink).toEqual([]);
    s.stage.ink({ colour: "ink", width: 18, points: [5, 5] });
    s.stage.item({ id: "bi_t", kind: "table", x: 0, y: 0, w: 300, h: 88, cells: [["a", "b"]] });
    expect(s.stage.snapshot().items).toEqual([{ id: "bi_t", kind: "table", x: 0, y: 0, w: 300, h: 88, colour: "ink", cells: [["a", "b"]] }]);
    expect(() => s.stage.item({ id: "x_1", kind: "text", x: 0, y: 0, w: 10, h: 10 })).toThrow();
    s.stage.clearCards();
    expect(s.stage.snapshot()).toMatchObject({ ink: [], cards: [], items: [] });
  });
  it("marks where a conversation was summarised", async () => {
    const { s } = await start(new FakeDriver());
    s.stage.bubble("user", "hello");
    s.stage.compacted("h_first");
    expect(s.stage.snapshot().bubbles.at(-1)).toMatchObject({ mark: "compacted", text: "" });
  });
});
