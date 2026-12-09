import { Readable } from "node:stream";
import { afterEach, expect, it } from "vitest";
import type { Hatchling } from "@egg/schema";
import { Router } from "../src/http/router.ts";
import { rememberTool } from "../src/memory/remember-tool.ts";
import { memoryRoutes } from "../src/memory/routes.ts";
import { edit, forget, keep, list, openMemories, recall } from "../src/memory/store.ts";
import { elsewhereTool } from "../src/runs/elsewhere.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { first, newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const helper = (id: string, name: string) => ({ id, name, job: "Keep orders tidy", kind: "tidier", runs: "local", schedule: "manual", scope: { read: [], write: [], definition: false, internet: false }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 30000, runsPerDay: 20 }, createdBy: "h_first", why: "x" }) as unknown as Hatchling;
const close: Services[] = [];
afterEach(async () => { while (close.length) { const s = close.pop()!; await s.stop(); await s.egg.close(); } });

async function make() {
  const driver = new FakeDriver();
  const egg = await newEgg(false);
  const pip = helper("h_tidy", "Pip"), ada = helper("h_books", "Ada");
  Object.assign(egg.definition.hatchlings as Record<string, unknown>, { h_tidy: pip, h_books: ada });
  const s = new Services(egg, { driver, settings, keys: {} });
  close.push(s);
  return { s, driver, pip, ada };
}
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);
function say(s: Services, text: string, when: Date, talk?: string) {
  const b = s.stage.bubble("user", text, { talk });
  s.egg.db.run("UPDATE stage SET at=?,json=json_set(json,'$.at',?) WHERE id=?", when.toISOString(), when.toISOString(), b.id);
  return b.id;
}
async function call(r: Router, method: string, url: string, body?: unknown) {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), { url, method, headers: {} });
  let status = 0, text = "";
  const res = { writableEnded: false, headersSent: false, setHeader() { return this; }, writeHead(code: number) { status = code; this.headersSent = true; return this; }, end(t: string) { text = t; this.writableEnded = true; } };
  await r.handle(req as never, res as never);
  return { status, json: JSON.parse(text || "{}") };
}

it("keeps what the owner asks to remember at once, tied to the words and to the helper who heard it", async () => {
  const { s, pip } = await make();
  const said = s.stage.bubble("user", "Remember that I take oat milk.").id;
  expect(await rememberTool(s, { hatchling: first(s.egg) }).handler({ subject: "Coffee  Order", fact: "Oat milk, no sugar." })).toBe("Kept.");
  const talk = s.talks.helper(pip.id);
  const toPip = s.stage.bubble("user", "Invoices are due on the 5th.", { talk }).id;
  await rememberTool(s, { hatchling: pip, talk }).handler({ subject: "Invoices", fact: "Due on the 5th." });
  const kept = list(s.egg.db);
  expect(kept.map(m => m.subject)).toEqual(["invoices", "coffee order"]);
  expect(kept[0]).toMatchObject({ thread: talk, bubble: toPip, helper: pip.id, by: "said" });
  expect(kept[1]).toMatchObject({ thread: s.stage.thread, bubble: said, helper: null, by: "said" });
  // Saying it again under the same subject corrects it.
  await rememberTool(s, { hatchling: first(s.egg) }).handler({ subject: "coffee order", fact: "Black." });
  expect(list(s.egg.db, "coffee").map(m => m.fact)).toEqual(["Black."]);
  // Opal offers it in conversation; a run that only builds does not.
  const names = (run: Record<string, unknown>) => import("../src/runs/tools.ts").then(t => t.eggTools(s, { id: "r", tree: null, hatchling: first(s.egg), ...run }).map(x => x.name));
  expect(await names({ origin: "chat" })).toContain("remember");
  expect(await names({ origin: "chat", builds: true })).not.toContain("remember");
});

it("lets the owner edit and remove a memory, and a later night read of older words does not undo the edit", async () => {
  const { s } = await make();
  const db = s.egg.db;
  const b = say(s, "Workshop meets Thursday.", at(4, 21));
  keep(db, { subject: "Workshop / meeting", fact: "Thursday", thread: s.stage.thread, bubble: b, at: at(4, 21).toISOString(), by: "night" });
  keep(db, { subject: "Coffee", fact: "Oat milk", thread: s.stage.thread, by: "said" });
  const r = new Router();
  memoryRoutes(r, () => s);
  const listed = await call(r, "GET", "/api/memories");
  expect(listed.json.memories.map((m: { subject: string }) => m.subject)).toEqual(["coffee", "workshop / meeting"]);
  expect(listed.json.memories[0].who).toBe("Opal");
  const id = listed.json.memories[1].id as number;
  expect((await call(r, "PUT", `/api/memories/${id}`, { fact: "Friday at 10" })).json.memory).toMatchObject({ fact: "Friday at 10", subject: "workshop / meeting" });
  expect((await call(r, "PUT", `/api/memories/${id}`, { subject: "Coffee" })).status).toBe(409);
  expect((await call(r, "PUT", `/api/memories/${id}`, { fact: "" })).status).toBe(400);
  expect((await call(r, "GET", "/api/memories?q=friday")).json.memories).toHaveLength(1);
  // The night pass reading the same older words again keeps the owner's version.
  keep(db, { subject: "Workshop / meeting", fact: "Thursday", thread: s.stage.thread, bubble: b, at: at(4, 21).toISOString(), by: "night" });
  expect(recall(db, "workshop")[0]).toMatchObject({ fact: "Friday at 10", quote: "Workshop meets Thursday." });
  expect(edit(db, 999, { fact: "x" })).toBeUndefined();
  expect((await call(r, "DELETE", `/api/memories/${id}`)).status).toBe(200);
  expect((await call(r, "DELETE", `/api/memories/${id}`)).status).toBe(404);
  expect(recall(db, "workshop")).toEqual([]);
  expect(forget(db, id)).toBe(false);
});

it("gives a helper only the memories of its own work, and Opal all of them", async () => {
  const { s, pip, ada } = await make();
  const db = s.egg.db;
  const opal = s.stage.thread;
  keep(db, { subject: "Pip's own", fact: "Orders sorted by due date", thread: opal, helper: pip.id, by: "said" });
  keep(db, { subject: "Talk with pip", fact: "Orders ship on Mondays", thread: s.talks.helper(pip.id), by: "night" });
  keep(db, { subject: "Ada's talk", fact: "Orders are billed monthly", thread: s.talks.helper(ada.id), by: "night" });
  const handed = s.stage.createThread("Orders");
  s.runs.requests.opened(handed, pip.id, "Tidy orders", "r1");
  keep(db, { subject: "Handed thread", fact: "Orders over 100 need a check", thread: handed, by: "night" });
  keep(db, { subject: "Elsewhere", fact: "Orders from Lisbon", thread: opal, by: "night" });
  const subjects = async (h: Hatchling) => (JSON.parse(await elsewhereTool(s, { id: "x", hatchling: h }).handler({ memory: "orders" })) as { subject: string }[]).map(m => m.subject).sort();
  expect(await subjects(pip)).toEqual(["handed thread", "pip's own", "talk with pip"]);
  expect(await subjects(ada)).toEqual(["ada's talk"]);
  expect(await subjects(first(s.egg))).toHaveLength(5);
  expect(elsewhereTool(s, { id: "x", hatchling: pip }).description).toContain("memory");
  // Removing a talk takes its memories with it.
  db.run("DELETE FROM talks WHERE id=?", s.talks.helper(ada.id));
  expect(await subjects(first(s.egg))).toHaveLength(4);
});

it("reads helpers' conversations at night too, without opening a new day for them", async () => {
  const { s, driver, pip } = await make();
  const talk = s.talks.helper(pip.id);
  const b = say(s, "Always ship orders on Mondays.", at(4, 22), talk);
  driver.script({ say: JSON.stringify({ summary: "Shipping", cards: [], memories: [{ subject: "Shipping day", fact: "Mondays", bubble: b }] }) });
  const thread = s.stage.thread;
  await s.night.tick(at(5, 2));
  expect(driver.prompts).toHaveLength(1);
  expect(driver.prompts[0]).toContain("Always ship orders on Mondays.");
  expect(s.stage.thread).toBe(thread);
  expect(list(s.egg.db)[0]).toMatchObject({ subject: "shipping day", fact: "Mondays", thread: talk, bubble: b, helper: pip.id, by: "night" });
  expect(recall(s.egg.db, "shipping", pip.id)).toHaveLength(1);
  // Read once: the next tick has nothing new there.
  await s.night.tick(at(5, 3));
  expect(driver.prompts).toHaveLength(1);
});

it("keeps memories written in the first shape of the table", async () => {
  const { s } = await make();
  const db = s.egg.db;
  db.exec(`DROP TABLE memories; DELETE FROM memory_search;
    CREATE TABLE memories (id INTEGER PRIMARY KEY, subject TEXT NOT NULL UNIQUE, fact TEXT NOT NULL, thread TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE, bubble TEXT, card TEXT, at TEXT NOT NULL);
    CREATE TRIGGER memory_added AFTER INSERT ON memories BEGIN INSERT INTO memory_search(rowid,subject,fact) VALUES(new.rowid,new.subject,new.fact); END;`);
  db.run("INSERT INTO memories(subject,fact,thread,at) VALUES('workshop','Thursday',?,?)", s.stage.thread, at(4, 1).toISOString());
  openMemories(db);
  expect(list(db)).toMatchObject([{ subject: "workshop", fact: "Thursday", helper: null, by: "night" }]);
  expect(recall(db, "workshop")).toHaveLength(1);
});
