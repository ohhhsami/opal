import { afterEach, expect, it, vi } from "vitest";
import { Egg } from "../src/egg.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { elsewhereTool } from "../src/runs/elsewhere.ts";
import { Services } from "../src/services.ts";
import { first, newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const close: Services[] = [];
afterEach(async () => { while (close.length) { const s = close.pop()!; await s.stop(); await s.egg.close(); } });
const time = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);
const make = async (dir?: string) => {
  const driver = new FakeDriver();
  const egg = dir ? await Egg.open(dir) : await newEgg(false);
  const s = new Services(egg, { driver, settings, keys: {} });
  close.push(s);
  return { s, driver };
};
function say(s: Services, text: string, at: Date, talk?: string) {
  const b = s.stage.bubble("user", text, { talk });
  s.egg.db.run("UPDATE stage SET at=?,json=json_set(json,'$.at',?) WHERE id=?", at.toISOString(), at.toISOString(), b.id);
  return b.id;
}
function read(summary: string, bubble: string, card?: string) {
  return { say: JSON.stringify({ summary, cards: card ? [card] : [], memories: [{ subject: "Workshop / meeting", fact: summary, bubble, card }] }) };
}
const find = (s: Services, memory: string) => elsewhereTool(s, { id: "test", hatchling: first(s.egg) }).handler({ memory });

it("hands off once, opens a fresh session with the summary and preserves the source canvas and evidence across restarts", async () => {
  const { s, driver } = await make();
  const previous = s.stage.thread;
  const b = say(s, "Workshop meets Thursday.", time(4, 21));
  const card = s.stage.card({ kind: "note", content: { title: "Agenda" }, at: { x: 123, y: 72 } });
  driver.script(read("Prepare for Thursday.", b, card.id));
  await Promise.all([s.night.tick(time(5, 2)), s.night.tick(time(5, 2))]);
  const next = s.stage.snapshot();
  expect(next.thread).not.toBe(previous);
  expect(next.cards).toEqual([]);
  expect(next.handoff).toEqual({ summary: "Prepare for Thursday.", previous, cards: [{ id: card.id, thread: previous, title: "Agenda" }] });
  expect(JSON.parse(await find(s, "rksho"))[0]).toMatchObject({ thread: previous, bubble: b, card: card.id, quote: "Workshop meets Thursday." });
  expect(driver.prompts).toHaveLength(1);
  const dir = s.egg.dir;
  close.pop();
  await s.stop(); await s.egg.close();
  const reopened = await make(dir);
  expect(reopened.s.stage.snapshot().handoff).toEqual(next.handoff);
  say(reopened.s, "Anything to prepare?", time(5, 2, 15));
  await reopened.s.night.tick(time(5, 4));
  expect(reopened.s.stage.thread).toBe(next.thread);
  await reopened.s.runs.start({ origin: "chat", hatchling: "h_first", request: "What is next?" });
  expect(reopened.driver.prompts.some(p => p.includes("Prepare for Thursday.") && !p.includes("Workshop meets Thursday."))).toBe(true);
  reopened.s.stage.openThread(previous);
  expect(reopened.s.stage.snapshot().cards).toEqual([card]);
  expect(reopened.s.stage.dialogue(previous)[0]?.text).toBe("Workshop meets Thursday.");
});

it("waits for quiet across talks and active work, catches up after sleep, and leaves fresh daytime chats alone", async () => {
  const { s, driver } = await make();
  const prev = s.stage.thread;
  const b = say(s, "Workshop", time(4, 21));
  say(s, "Still talking", time(5, 2, 1), "w.helper");
  await s.night.tick(time(5, 1, 59));
  await s.night.tick(time(5, 2, 10));
  const busy = vi.spyOn(s.runs, "running").mockReturnValueOnce([{} as never]);
  await s.night.tick(time(5, 3));
  busy.mockRestore();
  expect(driver.prompts).toEqual([]);
  driver.script(read("Prepare for Thursday.", b));
  await s.night.tick(time(5, 9));
  expect(s.stage.thread).not.toBe(prev);
  const next = s.stage.thread;
  await s.night.tick(time(6, 3));
  say(s, "First message after breakfast", time(6, 9));
  await s.night.tick(time(6, 10));
  expect(s.stage.thread).toBe(next);
  expect(driver.prompts[0]).not.toContain("Still talking");
});

it("a new message or thread switch cancels an in-flight read, and invalid evidence rolls nothing forward", async () => {
  const { s, driver } = await make();
  const prev = s.stage.thread;
  const b = say(s, "Workshop", time(4, 21));
  let during = () => { say(s, "One more thing", time(5, 3)); };
  const spy = vi.spyOn(driver, "drive").mockImplementation(async o => {
    during();
    expect(o.signal.aborted).toBe(true);
    return { ok: true, tokens: 1, text: read("outdated", b).say };
  });
  await s.night.tick(time(5, 3));
  during = () => { s.stage.newThread(); s.stage.openThread(prev); };
  await s.night.tick(time(5, 3, 11));
  spy.mockRestore();
  driver.script(read("bogus", "wrong-id"));
  await s.night.tick(time(5, 3, 12));
  expect(s.stage.thread).toBe(prev);
  expect(s.egg.db.meta("night:day")).toBeUndefined();
  expect(await find(s, "Workshop")).toContain("No matching");
  driver.script(read("Prepare for Thursday.", b));
  await s.night.tick(time(5, 3, 23));
  expect(s.stage.thread).not.toBe(prev);
});

it("reads a long discussion in order, carries a correction forward and removes deleted source memories", async () => {
  const { s, driver } = await make();
  const oldest = s.stage.thread;
  const b = say(s, "Workshop meets Thursday.", time(4, 21));
  const long = say(s, "a".repeat(12500) + " last word", time(4, 22));
  driver.script(read("Thursday", b), { say: JSON.stringify({ summary: "Thursday", cards: [], memories: [] }) });
  // The first 10k fits with the short message and the rest goes in a second batch.
  await s.night.tick(time(5, 2));
  expect(driver.prompts).toHaveLength(2);
  expect(driver.prompts[1]).toContain(long);
  expect(driver.prompts[1]).toContain("last word");
  const source = s.stage.thread;
  const corrected = say(s, "Workshop actually meets Friday.", time(5, 21));
  driver.script(read("Friday", corrected));
  await s.night.tick(time(6, 2));
  expect(JSON.parse(await find(s, "workshop"))).toMatchObject([{ fact: "Friday", bubble: corrected, thread: source }]);
  expect(await find(s, "Thursday")).toContain("No matching");
  s.stage.removeThread(oldest);
  expect(JSON.parse(await find(s, "workshop"))).toHaveLength(1);
  s.stage.removeThread(source);
  expect(await find(s, "workshop")).toContain("No matching");
  expect(s.stage.snapshot().handoff).toBeUndefined();
});
