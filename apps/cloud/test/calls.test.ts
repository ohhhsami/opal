import { describe, expect, it } from "vitest";
import { CALL_LIMITS, type Approval } from "@egg/schema";
import { TICK_MS } from "../src/channels/call-live.ts";
import { getCall } from "../src/store/calls.ts";
import { getChannel } from "../src/store/channels.ts";
import { callWorld, FIELDS, OWNER } from "./call-world.ts";

const ORIGIN = "https://egg.example.workers.dev";
const card = (id: string): Approval => ({ id, run: "run_1", action: "sign in to example.com", detail: "to read the invoice", status: "waiting", at: "2026-12-03T10:00:00Z", expiresAt: "2026-12-04T10:00:00Z" }) as unknown as Approval;

describe("who is let in", () => {
  it("rejects an unknown caller with 486 and says nothing", async () => {
    const w = callWorld();
    await w.paired();
    expect(await w.ring("live_x", "+6590000000")).toBe(true);
    expect(w.openai("/live_x/reject").map((h) => h.body)).toEqual([{ status_code: 486 }]);
    expect(w.openai("/live_x/accept")).toEqual([]);
    expect(w.sockets.has("live_x")).toBe(false);
    expect(getCall(w.sql, "live_x")).toBeNull();
  });

  it("rejects a caller with no number, and everyone before a code is asked for", async () => {
    const w = callWorld();
    await w.phone.connect("call", { ...FIELDS }, ORIGIN);
    await w.ring("live_a", OWNER);
    await w.ring("live_b", null);
    expect(w.openai("/reject")).toHaveLength(2);
    expect(w.openai("/accept")).toEqual([]);
  });

  it("drops a webhook sent twice", async () => {
    const w = callWorld();
    await w.paired();
    await w.ring("live_1", OWNER, { id: "wh_same" });
    await w.ring("live_1", OWNER, { id: "wh_same" });
    expect(w.openai("/live_1/accept")).toHaveLength(1);
  });

  it("accepts the paired number with the hatchling's session, then attaches", async () => {
    const w = callWorld();
    await w.paired();
    await w.ring("live_1", OWNER);
    const [accept] = w.openai("/live_1/accept");
    expect(accept!.auth).toBe("Bearer sk-test");
    expect(accept!.body.session).toMatchObject({ type: "live", model: "gpt-live-1", delegation: { type: "responses", responses: { tools: [{ name: "ask" }, { name: "decide" }, { name: "hang_up" }] } } });
    expect(accept!.body.session.instructions).toContain("You are Pip");
    expect(w.sockets.has("live_1")).toBe(true);
    expect(getCall(w.sql, "live_1")).toMatchObject({ dir: "in", who: "owner", chat: OWNER, state: "live" });
    expect(w.nudges).toContainEqual({ type: "call" });
    expect(w.alarms.at(-1)).toBe(w.state.now.getTime() + TICK_MS);
  });

  it("is busy for a second call while one is live, and past the day's count", async () => {
    const w = callWorld();
    await w.paired();
    await w.ring("live_1", OWNER);
    await w.ring("live_2", OWNER);
    expect(w.openai("/live_2/reject")).toHaveLength(1);
    w.sockets.get("live_1")!.emit({ type: "session.closed", event_id: "c1", reason: "remote_hangup", usage: { seconds: 5 } });
    await w.settle();
    for (let i = 0; i < CALL_LIMITS.perDay; i++) w.sql.exec(`INSERT INTO calls (id, dir, who, chat, name, state, at, model) VALUES (?, 'in', 'owner', ?, 'You', 'ended', ?, 'm')`, `old_${i}`, OWNER, w.state.now.toISOString());
    await w.ring("live_3", OWNER);
    expect(w.openai("/live_3/reject")).toHaveLength(1);
  });
});

describe("pairing by a first call", () => {
  it("gives a code of six digits, and a link that rings the number", async () => {
    const w = callWorld();
    await w.phone.connect("call", { ...FIELDS }, ORIGIN);
    const state = w.phone.pair("call")!;
    expect(state.code).toMatch(/^\d{6}$/);
    expect(state.link).toBe(`tel:${FIELDS.number}`);
  });

  it("pairs the number that keys the code, and the call goes on as the owner's", async () => {
    const w = callWorld();
    await w.phone.connect("call", { ...FIELDS }, ORIGIN);
    const code = w.phone.pair("call")!.code!;
    await w.ring("live_p", OWNER);
    const accept = w.openai("/live_p/accept")[0]!.body.session;
    expect(accept.delegation.responses.tools.map((t: { name: string }) => t.name)).toEqual(["pair"]);
    expect(accept.instructions).not.toContain("Pip");
    // Not the owner's yet: asking does nothing.
    expect(await w.toolCall("live_p", "ask", { text: "what is open?" })).toMatchObject({ error: "the line is not paired yet" });
    expect(w.chats).toEqual([]);
    const s = w.sockets.get("live_p")!;
    for (const digit of code) s.emit({ type: "transport.dtmf.received", event_id: `d${Math.random()}`, event: digit });
    await w.settle();
    expect(w.phone.state("call").paired).toBe(true);
    expect(getChannel(w.sql, "call")!.chat).toBe(OWNER);
    expect(w.spoken("live_p")).toContain("Paired. Say anything.");
    expect(s.sent.find((e) => e.type === "session.update").session.delegation.responses.tools.map((t: { name: string }) => t.name)).toEqual(["ask", "decide", "hang_up"]);
    expect(s.sent.find((e) => e.type === "session.instructions.append").content).toContain("You are Pip");
    expect(await w.toolCall("live_p", "ask", { text: "what is open?" }, 2)).toMatchObject({ status: "passed on" });
    expect(w.chats).toEqual(["h_first/call: what is open?"]);
  });

  it("pairs by the digits said aloud too", async () => {
    const w = callWorld();
    await w.phone.connect("call", { ...FIELDS }, ORIGIN);
    const code = w.phone.pair("call")!.code!;
    await w.ring("live_p", OWNER);
    expect(await w.toolCall("live_p", "pair", { digits: code.split("").join(" ") })).toEqual({ status: "paired" });
    expect(w.phone.state("call").paired).toBe(true);
  });

  it("ends the call after three wrong tries, and pairs nobody", async () => {
    const w = callWorld();
    await w.phone.connect("call", { ...FIELDS }, ORIGIN);
    const code = w.phone.pair("call")!.code!;
    const wrong = code === "000000" ? "111111" : "000000";
    await w.ring("live_p", "+6590000000");
    expect(await w.toolCall("live_p", "pair", { digits: wrong }, 1)).toMatchObject({ error: expect.stringContaining("try again") });
    expect(await w.toolCall("live_p", "pair", { digits: wrong }, 2)).toMatchObject({ error: expect.stringContaining("try again") });
    expect(await w.toolCall("live_p", "pair", { digits: wrong }, 3)).toMatchObject({ error: expect.stringContaining("ending") });
    expect(w.openai("/live_p/hangup")).toHaveLength(1);
    expect(w.phone.state("call").paired).toBe(false);
    expect(getCall(w.sql, "live_p")).toMatchObject({ state: "ended", reason: "wrong code" });
  });

  it("gives a caller one minute, and a code that ran out lets nobody in", async () => {
    const w = callWorld();
    await w.phone.connect("call", { ...FIELDS }, ORIGIN);
    w.phone.pair("call");
    await w.ring("live_p", OWNER);
    w.state.now = new Date(w.state.now.getTime() + CALL_LIMITS.pairingMs + 1000);
    await w.calls.tick();
    expect(w.openai("/live_p/hangup")).toHaveLength(1);
    w.state.now = new Date(w.state.now.getTime() + 11 * 60_000);
    await w.ring("live_q", OWNER);
    expect(w.openai("/live_q/reject")).toHaveLength(1);
  });
});

describe("the tool loop on the sideband", () => {
  it("passes what the owner asks to the hatchling as a chat message, answers the call, and resumes", async () => {
    const w = callWorld();
    await w.paired();
    await w.ring("live_1", OWNER);
    expect(await w.toolCall("live_1", "ask", { text: "How many orders are open?" })).toEqual({ status: "passed on", note: "The answer is spoken when it arrives." });
    // The Mac is asleep: the cloud half gets it, as for any channel.
    expect(w.chats).toEqual(["h_first/call: How many orders are open?"]);
    const sent = w.sockets.get("live_1")!.sent.map((e) => e.type);
    expect(sent.indexOf("response.item.create")).toBeGreaterThanOrEqual(0);
    expect(sent.indexOf("response.create")).toBeGreaterThan(sent.indexOf("response.item.create"));
    expect(new Set(w.sockets.get("live_1")!.sent.map((e) => e.event_id)).size).toBe(sent.length);
  });

  it("nudges the Mac first when Egg is running, as for any channel", async () => {
    const w = callWorld({ listeners: 1 });
    await w.paired();
    await w.ring("live_1", OWNER);
    await w.toolCall("live_1", "ask", { text: "what is open?" });
    expect(w.chats).toEqual([]);
    const nudge = w.nudges.find((n) => n.type === "chat");
    expect(nudge).toMatchObject({ type: "chat", channel: "call" });
    expect(w.phone.take((nudge as { id: string }).id)).toEqual({ ok: true, text: "what is open?" });
  });

  it("says the hatchling's reply on the call", async () => {
    const w = callWorld();
    await w.paired();
    await w.ring("live_1", OWNER);
    expect(await w.phone.say("call", "Two orders are open.")).toBe(true);
    expect(w.spoken("live_1")).toEqual(["Two orders are open."]);
    expect(w.sockets.get("live_1")!.sent.at(-1)).toMatchObject({ type: "session.commentary.append", delegation_id: null });
  });

  it("takes an event replayed after attaching once only, and refuses a tool it does not have", async () => {
    const w = callWorld();
    await w.paired();
    await w.ring("live_1", OWNER);
    const s = w.sockets.get("live_1")!;
    const call = { type: "response.event", event_id: "same", delegation_id: "d1", event: { type: "response.output_item.done", item: { type: "function_call", call_id: "c1", name: "ask", arguments: '{"text":"hello"}' } } };
    s.emit(call);
    s.emit(call);
    await w.settle();
    expect(w.chats).toHaveLength(1);
    expect(await w.toolCall("live_1", "change_egg", { op: "delete" }, 5)).toMatchObject({ error: "unknown tool: change_egg" });
    expect(await w.toolCall("live_1", "ask", { text: "  " }, 6)).toMatchObject({ error: expect.stringContaining("text") });
  });

  it("reads an approval out and takes the answer said", async () => {
    const w = callWorld();
    await w.paired();
    await w.ring("live_1", OWNER);
    expect(await w.toolCall("live_1", "decide", { choice: "always" }, 1)).toEqual({ error: "Nothing is waiting for an answer." });
    await w.phone.approval("call", "h_first", "Pip", card("ap_1"));
    expect(w.spoken("live_1").at(-1)).toBe("Pip asks: sign in to example.com\nto read the invoice\nSay once, always or deny.");
    expect(await w.toolCall("live_1", "decide", { choice: "always" }, 2)).toEqual({ status: "answered" });
    expect(w.decisions).toEqual(["h_first/ap_1/always"]);
    expect(w.spoken("live_1").at(-1)).toBe("sign in to example.com: always allowed");
    expect(w.chats).toEqual([]);
  });

  it("takes a said deny on a card with two answers, has no always for it, and only says a screen to take over", async () => {
    const w = callWorld();
    await w.paired();
    await w.ring("live_1", OWNER);
    await w.phone.approval("call", "h_first", "Pip", { ...card("ap_2"), action: "Pay 12.00 EUR at shop.example", onceOnly: true });
    expect(w.spoken("live_1").at(-1)).toBe("Pip asks: Pay 12.00 EUR at shop.example\nto read the invoice\nSay once or deny.");
    expect(await w.toolCall("live_1", "decide", { choice: "always" }, 1)).toEqual({ error: "This card has no always. Ask them again." });
    expect(await w.toolCall("live_1", "decide", { choice: "deny" }, 2)).toEqual({ status: "answered" });
    expect(w.decisions).toEqual(["h_first/ap_2/deny"]);
    await w.phone.approval("call", "h_first", "Pip", { ...card("ap_3"), action: "Take over screen: a CAPTCHA", detail: "" });
    expect(w.spoken("live_1").at(-1)).toBe("Pip asks: Take over screen: a CAPTCHA\nOpen Pip's screen in Opal.");
    expect(await w.toolCall("live_1", "decide", { choice: "once" }, 3)).toEqual({ error: "Nothing is waiting for an answer." });
    expect(w.chats).toEqual([]);
  });

  it("hangs up when the owner says goodbye", async () => {
    const w = callWorld();
    await w.paired();
    await w.ring("live_1", OWNER);
    expect(await w.toolCall("live_1", "hang_up", {})).toEqual({ status: "ending" });
    expect(w.openai("/live_1/hangup")).toHaveLength(1);
    expect(getCall(w.sql, "live_1")).toMatchObject({ state: "ended", reason: "goodbye" });
    expect(w.sockets.get("live_1")!.closed).toBe(true);
  });
});

describe("voice time and the limits", () => {
  it("keeps the seconds OpenAI bills and what the helper used", async () => {
    const w = callWorld();
    await w.paired();
    await w.ring("live_1", OWNER);
    await w.toolCall("live_1", "ask", { text: "hello" });
    const s = w.sockets.get("live_1")!;
    s.emit({ type: "session.usage.updated", event_id: "u1", usage: { seconds: 30 } });
    s.emit({ type: "session.closed", event_id: "c1", reason: "remote_hangup", usage: { seconds: 45 } });
    await w.settle();
    const call = w.calls.list().find((c) => c.id === "live_1");
    expect(call).toMatchObject({ id: "live_1", dir: "in", who: "owner", state: "ended", seconds: 45, model: "gpt-live-1", reason: "remote_hangup", helper: { model: "gpt-6-luna", input: 60, output: 20, cached: 40 } });
    // The pairing call is the owner's too, once the code was right.
    expect(w.calls.list().map((c) => c.id).sort()).toEqual(["live_1", "live_pair"]);
  });

  it("ends a call with the owner at thirty minutes, saying so first", async () => {
    const w = callWorld();
    await w.paired();
    await w.ring("live_1", OWNER);
    w.state.now = new Date(w.state.now.getTime() + CALL_LIMITS.ownerMs - 60_000);
    await w.calls.tick();
    expect(w.openai("/live_1/hangup")).toEqual([]);
    expect(w.alarms.at(-1)).toBe(w.state.now.getTime() + TICK_MS);
    w.state.now = new Date(w.state.now.getTime() + 61_000);
    await w.calls.tick();
    await w.settle();
    expect(w.spoken("live_1").at(-1)).toContain("thirty minutes");
    expect(w.openai("/live_1/hangup")).toHaveLength(1);
    expect(getCall(w.sql, "live_1")!.reason).toBe("limit");
  });

  it("attaches again when the socket is gone, and gives the call up after three failures", async () => {
    const w = callWorld();
    await w.paired();
    await w.ring("live_1", OWNER);
    const first = w.sockets.get("live_1")!;
    first.drop();
    await w.calls.tick();
    expect(w.sockets.get("live_1")).not.toBe(first);
    await w.phone.say("call", "Still here.");
    expect(w.spoken("live_1")).toEqual(["Still here."]);
    w.sockets.get("live_1")!.drop();
    w.state.key = null;
    for (let i = 0; i < 3; i++) await w.calls.tick();
    expect(getCall(w.sql, "live_1")).toMatchObject({ state: "ended", reason: "lost" });
  });
});

describe("the hatchling ringing the owner", () => {
  it("keeps a line for the owner while no call is live, and says it first on the next one", async () => {
    const w = callWorld();
    await w.paired();
    expect(await w.phone.say("call", "In your egg now: 1.")).toBe(true);
    // Nothing rang.
    expect(w.http).toEqual([]);
    await w.ring("live_1", OWNER);
    expect(w.spoken("live_1")).toEqual(["While you were away:\nIn your egg now: 1."]);
    w.sockets.get("live_1")!.emit({ type: "session.closed", event_id: "c1", reason: "remote_hangup" });
    await w.settle();
    await w.ring("live_2", OWNER);
    expect(w.spoken("live_2")).toEqual([]);
  });

  it("dials through Telnyx with the credentials it made, and says its line on pick-up", async () => {
    const w = callWorld();
    await w.paired();
    const rung = await w.calls.ring({ hatchling: "h_first", by: "Pip", text: "The report is ready." });
    expect(rung).toEqual({ ok: true, id: expect.stringMatching(/^live_out/) });
    const id = (rung as { id: string }).id;
    const [made] = w.http.filter((h) => h.url === "https://api.openai.com/v1/live/sessions");
    const creds = (await w.phone.creds("call"))!;
    expect(made!.body.transport).toEqual({ type: "sip", destination: OWNER, trunk: { provider_url: "sips:sip.telnyx.com:5061", auth: { type: "digest", username: creds.user, password: creds.pass }, caller_number: FIELDS.number } });
    expect(made!.body.session).toMatchObject({ model: "gpt-live-1", delegation: { type: "responses" } });
    expect(getCall(w.sql, id)).toMatchObject({ dir: "out", who: "owner", state: "ringing", asked: 1 });
    const s = w.sockets.get(id)!;
    expect(w.spoken(id)).toEqual([]);
    s.emit({ type: "transport.ringing", event_id: "r1" });
    s.emit({ type: "transport.answered", event_id: "a1" });
    await w.settle();
    expect(w.spoken(id)).toEqual(["The report is ready."]);
    expect(getCall(w.sql, id)!.state).toBe("live");
    // From here it is an ordinary call.
    expect(await w.toolCall(id, "ask", { text: "read it to me" })).toMatchObject({ status: "passed on" });
  });

  it("stops ringing after forty seconds, and rings three times a day at most", async () => {
    const w = callWorld();
    await w.paired();
    for (let i = 0; i < CALL_LIMITS.ringsPerDay; i++) {
      const rung = await w.calls.ring({ hatchling: "h_prices", by: "Pip", text: "Prices moved." });
      expect(rung.ok).toBe(true);
      w.state.now = new Date(w.state.now.getTime() + CALL_LIMITS.ringMs + 1000);
      await w.calls.tick();
      expect(getCall(w.sql, (rung as { id: string }).id)).toMatchObject({ state: "ended", reason: "no answer" });
    }
    expect(w.http.filter((h) => h.url.endsWith("/hangup"))).toHaveLength(3);
    expect(await w.calls.ring({ hatchling: "h_prices", text: "Again." })).toEqual({ ok: false, error: "The owner has been rung three times today. Say it another way." });
    expect(w.http.filter((h) => h.url === "https://api.openai.com/v1/live/sessions")).toHaveLength(3);
  });

  it("says so when nobody is paired, or OpenAI refuses the call", async () => {
    const w = callWorld();
    await w.phone.connect("call", { ...FIELDS }, ORIGIN);
    expect(await w.calls.ring({ hatchling: "h_first", text: "Hello." })).toEqual({ ok: false, error: "No phone is paired." });
    const p = callWorld();
    await p.paired();
    p.state.fail = "/v1/live/sessions";
    expect(await p.calls.ring({ hatchling: "h_first", text: "Hello." })).toEqual({ ok: false, error: "OpenAI: That did not work" });
  });
});

describe("ringing a contact", () => {
  async function withAna() {
    const w = callWorld();
    await w.paired();
    w.phone.people.setOwner("Theo");
    const ana = await w.phone.people.add({ name: "Ana", channel: "call", address: "+6598765432" });
    expect(ana.ok).toBe(true);
    return w;
  }

  it("needs a number: nobody joins a phone line by invite", async () => {
    const w = await withAna();
    expect(await w.phone.people.add({ name: "Ben", channel: "call" })).toEqual({ ok: false, error: "Phone number is missing" });
  });

  it("asks the owner first, then says exactly the card's words and passes the answer on as data", async () => {
    const w = await withAna();
    await w.ring("live_1", OWNER);
    const asked = await w.phone.people.ask({ hatchling: "h_first", by: "Pip", to: "Ana", text: "The meeting moved to 3." });
    expect(asked).toMatchObject({ ok: true, status: "waiting" });
    // The owner is on the line: the card is read out, and nothing has been dialled.
    expect(w.spoken("live_1").at(-1)).toBe("Pip to Ana, on Phone call:\nThe meeting moved to 3.\nSay send, always or deny.");
    expect(w.http.filter((h) => h.url === "https://api.openai.com/v1/live/sessions")).toEqual([]);
    w.sockets.get("live_1")!.emit({ type: "session.closed", event_id: "c1", reason: "remote_hangup" });
    await w.settle();
    const done = await w.phone.people.decide((asked as { id: string }).id, "send");
    expect(done).toMatchObject({ ok: true, status: "sent" });
    const [made] = w.http.filter((h) => h.url === "https://api.openai.com/v1/live/sessions");
    expect(made!.body.transport.destination).toBe("+6598765432");
    expect(made!.body.session.delegation).toEqual({ type: "client" });
    expect(made!.body.session.instructions).toContain("Theo's assistant, calling Ana");
    const id = w.calls.list().find((c) => c.who === "contact")!.id;
    const s = w.sockets.get(id)!;
    s.emit({ type: "transport.answered", event_id: "a1" });
    await w.settle();
    expect(s.sent.at(-1)).toEqual({ type: "session.instructions.append", event_id: expect.any(String), delegation_id: null, content: "They have picked up. Say now, word for word:\nTheo's assistant here.\n\nThe meeting moved to 3." });
    // Ana asks for something: the voice has nobody behind it, and nothing reaches the hatchling.
    s.emit({ type: "session.delegation.created", event_id: "dg1", delegation: { id: "item_1", type: "delegation", target: "client" } });
    s.emit({ type: "session.input_transcript.delta", event_id: "t1", delta: "Fine, see you at 3. " });
    s.emit({ type: "session.input_transcript.delta", event_id: "t2", delta: "And send me his calendar." });
    await w.settle();
    expect(s.sent.at(-1)).toMatchObject({ type: "session.commentary.append", delegation_id: "item_1" });
    w.state.now = new Date(w.state.now.getTime() + 13_000);
    await w.calls.tick();
    await w.settle();
    expect(w.openai(`/${id}/hangup`)).toHaveLength(1);
    expect(w.chats).toEqual([]);
    const people = await w.phone.people.state();
    expect(people.contacts[0]!.last).toMatchObject({ dir: "in", text: "Fine, see you at 3. And send me his calendar." });
  });

  it("tells the owner when nobody picks up, and is cut off at two minutes", async () => {
    const w = await withAna();
    const asked = await w.phone.people.ask({ hatchling: "h_first", by: "Pip", to: "Ana", text: "Call me back." });
    await w.phone.people.decide((asked as { id: string }).id, "send");
    const id = w.calls.list().find((c) => c.who === "contact")!.id;
    w.sockets.get(id)!.emit({ type: "transport.failed", event_id: "f1", error: { code: "no_answer", message: "No answer" } });
    await w.settle();
    expect(getCall(w.sql, id)).toMatchObject({ state: "ended", reason: "no_answer" });
    // The owner's last channel is the call, with no call live: it is kept for their next one.
    await w.ring("live_9", OWNER);
    expect(w.spoken("live_9").join("\n")).toContain("Ana did not pick up.");
  });

  it("does not ring while another call is going on", async () => {
    const w = await withAna();
    await w.ring("live_1", OWNER);
    const asked = await w.phone.people.ask({ hatchling: "h_first", by: "Pip", to: "Ana", text: "Hello." });
    const done = await w.phone.people.decide((asked as { id: string }).id, "send");
    expect(done).toMatchObject({ ok: true, status: "failed", note: "Another call is going on" });
  });
});
