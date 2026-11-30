import { describe, expect, it } from "vitest";
import type { People, StreamEventBody } from "@egg/schema";
import { messageTool } from "../src/cloud/people.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const base = { egg: "Test", agent: "fake" as const, ears: "live" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const ana = { id: "ct_ana12345", name: "Ana", channel: "telegram" as const, address: "8", always: false, invite: null, at: "2026-11-30T10:00:00Z", last: null, picture: "data:image/png;base64,AAAA" };
const waiting = { id: "ms_one12345", contact: ana.id, name: "Ana", channel: "telegram" as const, hatchling: "h_first", text: "Meeting moved to 3", at: "2026-11-30T10:00:00Z", expiresAt: "2026-12-01T10:00:00Z", status: "waiting" as const, note: null, doneAt: null };

/** An egg with a stand-in cloud that holds one person, Ana. */
async function world() {
  const egg = await newEgg();
  const people: People = { owner: "Theo", contacts: [ana], waiting: [], recent: [], sentToday: 0 };
  const calls: { method: string; path: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    const body = init.body ? JSON.parse(String(init.body)) : null;
    calls.push({ method: init.method ?? "GET", path, body });
    const answer = path === "/people" ? people
      : path === "/messages" ? { ok: true, id: waiting.id, status: "waiting", note: "Waiting for the owner. It goes to Ana when they say yes." }
      : path.startsWith("/messages/") ? { ok: true, id: waiting.id, status: "sent" }
      : { ok: true };
    return new Response(JSON.stringify(answer), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const s = new Services(egg, { driver: new FakeDriver([]), settings: base, keys: { cloudUrl: "https://cloud.test", cloudToken: "t" }, fetcher });
  // What was emitted, without the number and time the stream adds.
  const events: StreamEventBody[] = [];
  egg.stream.subscribe(({ seq: _seq, at: _at, ...ev }) => void events.push(ev as StreamEventBody));
  return { s, people, calls, events };
}

describe("the people a hatchling may message", () => {
  it("shows waiting messages in the app, and says when someone wrote back, once", async () => {
    const w = await world();
    w.people.waiting = [waiting];
    // Something said before Egg looked is not news.
    w.people.contacts = [{ ...ana, last: { at: "2026-11-30T09:00:00Z", dir: "in", text: "old" } }];
    await w.s.phone.nudged({ type: "people" });
    expect(w.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /people"]);
    expect(w.events).toContainEqual({ type: "messages", messages: [waiting] });
    w.people.contacts = [{ ...ana, last: { at: "2026-11-30T11:00:00Z", dir: "in", text: "Fine, see you at 3" } }];
    await w.s.phone.nudged({ type: "people" });
    await w.s.phone.nudged({ type: "people" });
    expect(w.events.filter((e) => e.type === "notice")).toEqual([{ type: "notice", text: "Ana: Fine, see you at 3" }]);
  });

  it("gives a run a tool that lists who it can reach, and asks the worker to send", async () => {
    const w = await world();
    const h = w.s.egg.definition.hatchlings.h_first!;
    const tool = messageTool(w.s, h);
    expect(await tool.handler({})).toBe("You can message: Ana (telegram).");
    w.calls.length = 0;
    expect(await tool.handler({ to: "Ana", text: "Meeting moved to 3" })).toBe("Waiting for the owner. It goes to Ana when they say yes.");
    expect(w.calls[0]).toEqual({ method: "POST", path: "/messages", body: { hatchling: "h_first", to: "Ana", text: "Meeting moved to 3", ...(h.name ? { by: h.name } : {}) } });
  });

  it("passes the owner's answer up, with their own words when they changed them", async () => {
    const w = await world();
    expect(await w.s.phone.people.decide(waiting.id, "send", "Meeting moved to 4")).toEqual({ ok: true, id: waiting.id, status: "sent" });
    expect(w.calls[0]).toEqual({ method: "POST", path: `/messages/${waiting.id}`, body: { decision: "send", text: "Meeting moved to 4" } });
  });
});

describe("who is in a phone booth", () => {
  const calls = (w: Awaited<ReturnType<typeof world>>) => w.events.filter((e) => e.type === "calls").at(-1);
  it("a hatchling while its message waits, with the person's face and the words, and the first hatchling when she writes back", async () => {
    const w = await world();
    // A message written now, so it is inside the booth's five minutes.
    const now = new Date().toISOString();
    w.people.waiting = [{ ...waiting, hatchling: "h_prices", at: now }];
    await w.s.phone.nudged({ type: "people" });
    expect(calls(w)).toMatchObject({ calls: [{ hatchling: "h_prices", channel: "telegram", name: "Ana", picture: ana.picture, dir: "out", text: "Meeting moved to 3" }] });
    // Turned down: the booth goes at once.
    w.people.waiting = [];
    await w.s.phone.nudged({ type: "people" });
    expect(calls(w)).toMatchObject({ calls: [] });
    // She writes: the first hatchling takes it, listening.
    w.people.contacts = [{ ...ana, last: { at: new Date().toISOString(), dir: "in", text: "Fine" } }];
    await w.s.phone.nudged({ type: "people" });
    expect(calls(w)).toMatchObject({ calls: [{ hatchling: "h_first", name: "Ana", dir: "in", text: "Fine" }] });
    w.s.phone.calls.close();
  });

  it("the first hatchling while the owner writes from their phone, then while it answers", async () => {
    const w = await world();
    await w.s.phone.people.state();
    w.s.phone.calls.ownerLine("telegram", "in", "what is open?");
    expect(calls(w)).toMatchObject({ calls: [{ hatchling: "h_first", name: "Theo", dir: "in", text: "what is open?" }] });
    w.s.phone.calls.ownerLine("telegram", "out", "Two orders.");
    expect(calls(w)).toMatchObject({ calls: [{ hatchling: "h_first", name: "Theo", dir: "out", text: "Two orders." }] });
    w.s.phone.calls.close();
  });
});
