import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { memoryDb, pip } from "../../cloud/test/db.ts";
import { type Core } from "../../cloud/src/core.ts";
import { RunLoop } from "../../cloud/src/run/loop.ts";
import { localOutcome } from "../../cloud/src/run/delivery.ts";
import { getRun, setRun, startRun } from "../../cloud/src/store/runs.ts";
import { ack, appendItem, pull, type NewItem } from "../../cloud/src/store/inbox.ts";
import { setMeta } from "../../cloud/src/store/sql.ts";
import { Services } from "../src/services.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { newEgg } from "./fixture.ts";

it("delivers the routine's full final answer once across a failed download and a lost acknowledgement", async () => {
  const sql = memoryDb();
  const run = "run_reading";
  const answer = "Daily reading\n" + "A long result. ".repeat(100).trimEnd();
  startRun(sql, { id: run, trigger: "schedule", task: 'Routine "Daily reading": Send the reading.', base_commit: null }, new Date());
  setRun(sql, run, { status: "running" });
  const bytes = new TextEncoder().encode(JSON.stringify({ type: "result", subtype: "success", result: answer }) + "\n");
  const pending: Promise<void>[] = [];
  const files = new Map<string, Uint8Array>();
  let read = false;
  const core = {
    sql, id: pip.id, object: pip.id, identity: () => ({ hatchling: pip }), watched: () => false,
    machine: { running: true, keepAwake: async () => {}, touch: () => {}, bytes: async () => { if (read) return new Uint8Array(); read = true; return bytes; },
      sh: async () => ({ out: "0" }), run: async () => ({ out: "" }), sleep: async () => true },
    env: { WORKSPACES: { put: async (key: string, body: Uint8Array) => files.set(key, body) } },
    append: (item: NewItem) => appendItem(sql, pip.id, item, new Date()), log: () => {}, after: async () => {},
    background: (work: () => Promise<void>) => pending.push(work()), ended: async () => {},
  } as unknown as Core;
  const loop = new RunLoop(core);
  expect(await loop.begin("manual", "Other work")).toEqual({ run: null, reason: "busy" });
  await loop.tick();
  await Promise.all(pending);
  const outcome = () => localOutcome(sql, getRun(sql, run)!);
  expect(outcome()).toMatch(/^pending:/);

  let offline = true;
  let loseAck = true;
  const json = (body: unknown) => Response.json(body);
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/inbox")) return json(pull(sql, pip.id, Number(url.searchParams.get("after"))));
    if (url.pathname.includes("/files/")) {
      if (offline) throw new Error("offline");
      const data = files.get(decodeURIComponent(url.pathname.slice(1)))!;
      return new Response(Buffer.from(data));
    }
    if (url.pathname.endsWith("/ack")) {
      ack(sql, JSON.parse(String(init?.body)), new Date());
      if (loseAck) { loseAck = false; throw new Error("response lost"); }
    }
    return json({});
  };
  const egg = await newEgg(false);
  egg.definition.hatchlings[pip.id] = pip;
  const s = new Services(egg, { driver: new FakeDriver(), settings: { egg: "Test", agent: "fake", models: {} } as never,
    keys: { cloudUrl: "https://worker.test", cloudToken: "test" }, fetcher });
  await expect(s.cloud.pull(pip)).rejects.toThrow("offline");
  expect(egg.db.meta(`inbox:${pip.id}`)).toBeUndefined();
  offline = false;
  await expect(s.cloud.pull(pip)).rejects.toThrow("response lost");
  await Promise.all([s.cloud.pull(pip), s.cloud.pull(pip)]);
  expect(outcome()).toMatch(/^done/);
  const replies = s.talks.bubbles(`w.${pip.id}`);
  expect(replies).toHaveLength(1);
  const file = replies[0]!.attachments![0]!;
  expect(file.name).toContain("Daily reading");
  expect(readFileSync(join(egg.dir, "files", file.id), "utf8")).toBe(answer);
  expect(egg.db.all("SELECT id FROM files")).toHaveLength(1);
  expect(egg.db.all("SELECT * FROM cloud_receipts WHERE pending=1")).toEqual([]);
});

it("rejects an empty successful exit even when another run left a successful result", async () => {
  const sql = memoryDb();
  const run = "run_empty";
  startRun(sql, { id: run, trigger: "manual", task: null, base_commit: null }, new Date());
  setRun(sql, run, { status: "running" });
  setMeta(sql, "run.result", { ok: true, text: "A previous answer.", run: "run_old" });
  const core = { sql, log: vi.fn(), after: vi.fn(), background: vi.fn(), machine: { running: true,
    keepAwake: vi.fn(), touch: vi.fn(), bytes: async () => new Uint8Array(), sh: async () => ({ out: "0" }) } } as unknown as Core;
  await new RunLoop(core).tick();
  expect(getRun(sql, run)?.outcome).toContain("no final result");
});

it("settles the original cloud question when the owner answers after a local restart", async () => {
  const sql = memoryDb();
  appendItem(sql, pip.id, { run: "run_question", key: "ask_pick", kind: "question", risk: "ask", why: "Choose a day.",
    baseCommit: null, sources: [], payload: { question: "Which day?", options: ["Monday", "Tuesday"] } }, new Date());
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/inbox")) return Response.json(pull(sql, pip.id, Number(url.searchParams.get("after"))));
    if (url.pathname.endsWith("/ack")) ack(sql, JSON.parse(String(init?.body)), new Date());
    if (url.pathname.endsWith("/run")) return Response.json({ run: "run_followup" });
    return Response.json({});
  };
  const egg = await newEgg(false);
  egg.definition.hatchlings[pip.id] = pip;
  const start = () => new Services(egg, { driver: new FakeDriver(), settings: { egg: "Test", agent: "fake", models: {} } as never,
    keys: { cloudUrl: "https://worker.test", cloudToken: "test" }, fetcher });
  const first = start();
  expect(await first.cloud.pull(pip)).toEqual([{ seq: 1, outcome: "held" }]);
  const question = first.stage.askOf("cloud-question:1")!;
  const restarted = start();
  expect(restarted.stage.answer(question.askId, "Monday")).toBe(true);
  await expect.poll(() => sql.exec("SELECT outcome FROM inbox WHERE run='run_question'")[0]?.outcome).toBe("applied");
  expect(egg.db.get("SELECT run, kind, outcome FROM cloud_receipts WHERE helper=? AND seq=1", pip.id))
    .toEqual({ run: "run_question", kind: "question", outcome: "applied" });
});

it("applies an item on one Mac only: the one in use", async () => {
  const sql = memoryDb();
  appendItem(sql, pip.id, { run: "run_two", key: "find_two_macs", kind: "finding", risk: "auto", why: "Seen once.",
    baseCommit: null, sources: [], payload: { title: "Price up", card: { kind: "note", content: { text: "Up 4%" } } } }, new Date());
  let inUse = "";
  const mac = async () => {
    const egg = await newEgg(false);
    egg.definition.hatchlings[pip.id] = pip;
    const fetcher: typeof fetch = async (input, init) => {
      const url = new URL(String(input));
      const named = url.searchParams.get("mac");
      if (url.pathname.endsWith("/inbox")) return Response.json(pull(sql, pip.id, Number(url.searchParams.get("after")), undefined, named ? { mac: named, claims: named === inUse } : undefined));
      if (url.pathname.endsWith("/ack")) ack(sql, JSON.parse(String(init?.body)), new Date());
      return Response.json({});
    };
    return new Services(egg, { driver: new FakeDriver(), settings: { egg: "Test", agent: "fake", models: {} } as never,
      keys: { cloudUrl: "https://worker.test", cloudToken: "test" }, fetcher });
  };
  const a = await mac(), b = await mac();
  try {
    inUse = a.phone.mac();
    expect(await b.cloud.pull(pip)).toEqual([]);
    expect(await a.cloud.pull(pip)).toEqual([{ seq: 1, outcome: "applied" }]);
    inUse = b.phone.mac();
    expect(await b.cloud.pull(pip)).toEqual([]);
    expect(b.egg.db.meta(`inbox:${pip.id}`)).toBe("1");
    expect(sql.exec("SELECT outcome FROM inbox WHERE seq=1")[0]?.outcome).toBe("applied");
  } finally { await a.stop(); await b.stop(); }
});

it("keeps a finding whose title is longer than a card's, with the title shortened", async () => {
  const sql = memoryDb();
  const title = "The checkout stopped at the card step for the order, nothing was paid";
  expect(title.length).toBeGreaterThan(60);
  appendItem(sql, pip.id, { run: "run_long", key: "find_long_title", kind: "finding", risk: "auto", why: "The order was not placed.",
    baseCommit: null, sources: [], payload: { title, card: { kind: "note", content: { text: "Nothing was paid." } } } }, new Date());
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/inbox")) return Response.json(pull(sql, pip.id, Number(url.searchParams.get("after"))));
    if (url.pathname.endsWith("/ack")) ack(sql, JSON.parse(String(init?.body)), new Date());
    return Response.json({});
  };
  const egg = await newEgg(false);
  egg.definition.hatchlings[pip.id] = pip;
  const s = new Services(egg, { driver: new FakeDriver(), settings: { egg: "Test", agent: "fake", models: {} } as never,
    keys: { cloudUrl: "https://worker.test", cloudToken: "test" }, fetcher });
  try {
    expect(await s.cloud.pull(pip)).toEqual([{ seq: 1, outcome: "applied" }]);
    const card = JSON.parse(egg.db.get<{ json: string }>("SELECT json FROM stage WHERE kind='card' ORDER BY at DESC LIMIT 1")!.json);
    expect(card.content.title).toHaveLength(60);
    expect(card.content.title.endsWith("…")).toBe(true);
    expect(card.content.text).toBe("Nothing was paid.");
  } finally { await s.stop(); }
});
