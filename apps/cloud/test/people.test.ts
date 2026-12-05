import { describe, expect, it } from "vitest";
import { MESSAGES_PER_DAY, type Nudge } from "@egg/schema";
import type { Adapter } from "../src/channels/adapter.ts";
import { Phone } from "../src/channels/phone.ts";
import { telegram } from "../src/channels/telegram.ts";
import { migrateChannels } from "../src/store/channels.ts";
import { memoryDb } from "./db.ts";

const TOKEN = "123456789:AAExampleExampleExampleExampleExample";
const text = (update_id: number, chat: number, words: string) => ({ update_id, message: { message_id: update_id, chat: { id: chat, type: "private" }, text: words } });
const press = (update_id: number, chat: number, data: string) => ({ update_id, callback_query: { id: `q${update_id}`, data, message: { message_id: 90, chat: { id: chat, type: "private" } } } });

/** Telegram, with the owner paired as chat 7, and a stand-in SMS with no buttons. */
async function world() {
  const sql = memoryDb();
  migrateChannels(sql);
  const sent: { method: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit = {}) => {
    // Ana (chat 8) has a profile picture; nobody else does.
    if (url.includes("/file/bot")) return new Response(new Uint8Array([137, 80, 78, 71, 1, 2, 3]), { headers: { "content-type": "image/png" } });
    const method = url.slice(url.lastIndexOf("/") + 1);
    const body = JSON.parse(String(init.body ?? "{}"));
    sent.push({ method, body });
    if (method === "getUserProfilePhotos") return Response.json({ ok: true, result: { photos: body.user_id === 8 ? [[{ file_id: "f8", width: 160 }]] : [] } });
    if (method === "getFile") return Response.json({ ok: true, result: { file_path: "photos/8.png" } });
    return Response.json({ ok: true, result: method === "getMe" ? { id: 42, username: "egg_test_bot" } : true });
  }) as unknown as typeof fetch;
  const tg = telegram(fetcher);
  const texts: { to: string; text: string }[] = [];
  const sms: Adapter = {
    buttons: false, buttonBytes: 0,
    connect: async (fields) => ({ bot: fields.number!, creds: { ...fields }, shown: {} }),
    receive: async () => null,
    send: async (_creds, to, words) => void texts.push({ to: to.chat, text: words }),
  };
  const state = { now: new Date("2026-11-30T10:00:00Z") };
  const nudges: Nudge[] = [];
  const phone = new Phone({
    sql,
    seal: async (name, value) => ({ iv: name, ct: value }),
    open: async (name, sealed) => (sealed.iv === name ? sealed.ct : null),
    adapter: (channel) => (channel === "sms" ? sms : tg),
    listeners: () => 0,
    nudge: (n) => void nudges.push(n),
    wakeAt: async () => undefined,
    chat: async () => ({ ok: true }),
    decide: async () => ({ ok: true, action: "x" }),
    now: () => state.now,
  });
  await phone.connect("telegram", { token: TOKEN }, "https://egg.example.workers.dev");
  const secret = sent.find((s) => s.method === "setWebhook")!.body.secret_token as string;
  const hook = (update: unknown) => phone.hook("telegram", { url: "https://egg.example.workers.dev/channel/telegram", headers: { "x-telegram-bot-api-secret-token": secret }, body: JSON.stringify(update) });
  await hook(text(1, 7, phone.pair("telegram")!.code!));
  sent.length = 0;
  const said = (chat: number) => sent.filter((s) => s.method === "sendMessage" && s.body.chat_id === String(chat)).map((s) => s.body);
  sent.length = 0;
  const people = phone.people;
  return { phone, people, hook, sent, said, texts, state, nudges, sql };
}

/** Adds Ana on Telegram and lets her join by her invite from chat 8. */
async function withAna(w: Awaited<ReturnType<typeof world>>, always = false) {
  w.people.setOwner("Theo");
  const added = await w.people.add({ name: "Ana", channel: "telegram", always });
  if (!added.ok) throw new Error(added.error);
  await w.hook(text(2, 8, `/start ${added.value.invite!.code}`));
  w.sent.length = 0;
  return added.value;
}

describe("contacts", () => {
  it("asks for the owner's name first, checks addresses, and keeps names apart", async () => {
    const w = await world();
    expect(await w.people.add({ name: "Ana", channel: "email", address: "ana@example.org" })).toEqual({ ok: false, error: "Add your name first" });
    w.people.setOwner("Theo");
    expect(await w.people.add({ name: "Ana", channel: "email", address: "not an address" })).toEqual({ ok: false, error: "Email address does not look right" });
    expect(await w.people.add({ name: "Ana", channel: "telegram", address: "12345" })).toEqual({ ok: false, error: "This channel joins by invite" });
    const ana = await w.people.add({ name: "Ana", channel: "email", address: "Ana@Example.org" });
    expect(ana).toMatchObject({ ok: true, value: { name: "Ana", address: "ana@example.org", invite: null, always: false } });
    expect(await w.people.add({ name: "ana", channel: "sms", address: "+15551234567" })).toEqual({ ok: false, error: "ana is already a contact" });
  });

  it("gives an invite-only contact a code and a link to the bot", async () => {
    const w = await world();
    w.people.setOwner("Theo");
    const ana = await w.people.add({ name: "Ana", channel: "telegram" });
    expect(ana.ok && ana.value.invite?.code).toMatch(/^[A-Z2-9]{8}$/);
    expect(ana.ok && ana.value.invite?.link).toBe(`https://t.me/egg_test_bot?start=${ana.ok && ana.value.invite?.code}`);
    expect(ana.ok && ana.value.address).toBeNull();
  });
});

describe("joining by invite", () => {
  it("makes that chat the contact's, tells both, and uses the code once", async () => {
    const w = await world();
    w.people.setOwner("Theo");
    const ana = await w.people.add({ name: "Ana", channel: "telegram" });
    const code = ana.ok ? ana.value.invite!.code : "";
    await w.hook(text(2, 8, `/start ${code}`));
    expect(w.said(8).map((m) => m.text)).toEqual(["Connected. Theo's assistant can write to you here, and Theo will see your replies."]);
    expect(w.said(7).map((m) => m.text)).toEqual(["Ana joined on Telegram."]);
    const now = (await w.people.state()).contacts[0]!;
    expect(now).toMatchObject({ address: "8", invite: null });
    // The same code from another chat does nothing.
    await w.hook(text(3, 9, code));
    expect(w.said(9)).toEqual([]);
  });

  it("still drops any other chat without a word", async () => {
    const w = await world();
    await withAna(w);
    await w.hook(text(5, 9, "hello"));
    await w.hook(text(6, 9, "ABCDEFGH"));
    expect(w.sent).toEqual([]);
  });
});

describe("a hatchling asking to message someone", () => {
  it("refuses a name the owner never added, and someone not joined yet", async () => {
    const w = await world();
    w.people.setOwner("Theo");
    await w.people.add({ name: "Bo", channel: "telegram" });
    expect(await w.people.ask({ hatchling: "h_first", to: "Cy", text: "hi" })).toEqual({ ok: false, error: "No contact named Cy. Contacts: Bo. Only the owner adds people." });
    expect(await w.people.ask({ hatchling: "h_first", to: "bo", text: "hi" })).toEqual({ ok: false, error: "Bo has not opened the invite yet." });
  });

  it("sends nothing until the owner says yes, then sends the exact words with whose assistant it is", async () => {
    const w = await world();
    await withAna(w);
    const asked = await w.people.ask({ hatchling: "h_first", by: "Pip", to: "ana", text: "The meeting moved to 3." });
    expect(asked).toMatchObject({ ok: true, status: "waiting" });
    expect(w.said(8)).toEqual([]);
    const card = w.said(7)[0]!;
    expect(card.text).toBe("Pip to Ana, on Telegram:\nThe meeting moved to 3.");
    const id = asked.ok ? asked.id : "";
    expect(card.reply_markup.inline_keyboard.flat().map((b: { text: string; callback_data: string }) => [b.text, b.callback_data])).toEqual([["1 Send", `ms|${id}|s`], ["2 Always", `ms|${id}|a`], ["3 Deny", `ms|${id}|d`]]);
    expect((await w.people.state()).waiting.map((m) => m.id)).toEqual([id]);
    expect(w.nudges).toContainEqual({ type: "people" });

    await w.hook(press(10, 7, `ms|${id}|s`));
    expect(w.said(8).map((m) => m.text)).toEqual(["Theo's assistant here.\n\nThe meeting moved to 3."]);
    expect(w.sent.find((s) => s.method === "editMessageText")?.body.text).toBe("Sent to Ana.");
    expect((await w.people.state()).waiting).toEqual([]);
    // Pressed again: nothing goes twice.
    w.sent.length = 0;
    await w.hook(press(11, 7, `ms|${id}|s`));
    expect(w.said(8)).toEqual([]);
    expect(w.sent.find((s) => s.method === "editMessageText")?.body.text).toBe("Already answered.");
    // The second message has no introduction.
    const again = await w.people.ask({ hatchling: "h_first", to: "Ana", text: "See you." });
    await w.people.decide(again.ok ? again.id : "", "send");
    expect(w.said(8).map((m) => m.text)).toEqual(["See you."]);
  });

  it("sends the owner's own words when they changed them, and nothing when they deny", async () => {
    const w = await world();
    await withAna(w);
    const one = await w.people.ask({ hatchling: "h_first", to: "Ana", text: "Meet at 3" });
    expect(await w.people.decide(one.ok ? one.id : "", "send", "Meet at 4")).toMatchObject({ ok: true, status: "sent" });
    expect(w.said(8).at(-1)?.text).toBe("Theo's assistant here.\n\nMeet at 4");
    const two = await w.people.ask({ hatchling: "h_first", to: "Ana", text: "Send me your address" });
    expect(await w.people.decide(two.ok ? two.id : "", "deny")).toMatchObject({ ok: true, status: "denied" });
    expect(w.said(8)).toHaveLength(1);
  });

  it("sends at once to someone marked Always, until the day's cap", async () => {
    const w = await world();
    await withAna(w);
    const first = await w.people.ask({ hatchling: "h_first", to: "Ana", text: "one" });
    await w.people.decide(first.ok ? first.id : "", "always");
    expect((await w.people.state()).contacts[0]!.always).toBe(true);
    for (let i = 1; i < MESSAGES_PER_DAY; i++) expect(await w.people.ask({ hatchling: "h_first", to: "Ana", text: `n${i}` })).toMatchObject({ ok: true, status: "sent" });
    w.sent.length = 0;
    const over = await w.people.ask({ hatchling: "h_first", to: "Ana", text: "too many" });
    expect(over).toMatchObject({ ok: true, status: "waiting" });
    expect(w.said(7)[0]!.text).toBe(`A helper to Ana, on Telegram:\ntoo many\n${MESSAGES_PER_DAY} sent today: this one asks.`);
    // A day later the cap is clear again.
    w.state.now = new Date("2026-12-01T10:30:00Z");
    expect(await w.people.ask({ hatchling: "h_first", to: "Ana", text: "next day" })).toMatchObject({ ok: true, status: "sent" });
  });

  it("lets a waiting message run out", async () => {
    const w = await world();
    await withAna(w);
    const asked = await w.people.ask({ hatchling: "h_first", to: "Ana", text: "hi" });
    w.state.now = new Date("2026-12-01T10:00:01Z");
    expect(await w.people.decide(asked.ok ? asked.id : "", "send")).toEqual({ ok: false, error: "This one has expired." });
    expect(w.said(8)).toEqual([]);
  });
});

describe("what a contact writes back", () => {
  it("goes to the owner as one line, and can approve nothing", async () => {
    const w = await world();
    await withAna(w);
    const asked = await w.people.ask({ hatchling: "h_first", to: "Ana", text: "hi" });
    w.sent.length = 0;
    await w.hook(text(20, 8, "Fine, see you at 3"));
    expect(w.said(7).map((m) => m.text)).toEqual(["Ana: Fine, see you at 3"]);
    expect((await w.people.state()).contacts[0]!.last).toMatchObject({ dir: "in", text: "Fine, see you at 3" });
    // Her pressing the owner's button, or typing 1, sends nothing.
    w.sent.length = 0;
    await w.hook(press(21, 8, `ms|${asked.ok ? asked.id : ""}|s`));
    expect(w.said(8)).toEqual([]);
    expect((await w.people.state()).waiting).toHaveLength(1);
  });
});

describe("a channel with no buttons", () => {
  it("asks the owner for 1, 2 or 3, and a bare number answers", async () => {
    const w = await world();
    await withAna(w);
    // The owner makes SMS the main channel, so the card goes there.
    await w.phone.connect("sms", { sid: "AC1", token: "t", number: "+15550000000" }, "https://egg.example.workers.dev");
    await w.phone.event("sms", { kind: "text", id: "s1", chat: "+15559999999", text: w.phone.pair("sms")!.code! });
    expect(w.phone.setMain("sms")).toBe(true);
    w.texts.length = 0;
    const asked = await w.people.ask({ hatchling: "h_first", to: "Ana", text: "Running late" });
    expect(w.texts.map((t) => t.text)).toEqual(["A helper to Ana, on Telegram:\nRunning late\n1 Send\n2 Always\n3 Deny"]);
    await w.phone.event("sms", { kind: "text", id: "s3", chat: "+15559999999", text: "1" });
    expect(w.said(8).map((m) => m.text)).toEqual(["Theo's assistant here.\n\nRunning late"]);
    expect(w.texts.at(-1)?.text).toBe("Sent to Ana.");
    expect(asked.ok).toBe(true);
  });
});

describe("what the room needs", () => {
  it("keeps the face of someone who joined, where the platform has one, and none for the rest", async () => {
    const w = await world();
    await withAna(w);
    w.people.setOwner("Theo");
    const bo = await w.people.add({ name: "Bo", channel: "telegram" });
    await w.hook(text(3, 9, `/start ${bo.ok ? bo.value.invite!.code : ""}`));
    const [ana, b] = (await w.people.state()).contacts;
    expect(ana!.picture).toBe(`data:image/png;base64,${btoa(String.fromCharCode(137, 80, 78, 71, 1, 2, 3))}`);
    expect(b!.picture).toBeNull();
  });

  it("lists what was just sent, for a minute, with when it went", async () => {
    const w = await world();
    await withAna(w);
    const asked = await w.people.ask({ hatchling: "h_first", to: "Ana", text: "hi" });
    w.state.now = new Date("2026-11-30T10:00:05Z");
    await w.people.decide(asked.ok ? asked.id : "", "send");
    expect((await w.people.state()).recent).toMatchObject([{ name: "Ana", text: "hi", status: "sent", doneAt: "2026-11-30T10:00:05.000Z" }]);
    w.state.now = new Date("2026-11-30T10:01:10Z");
    expect((await w.people.state()).recent).toEqual([]);
  });
});

it("retains ordered external receipts, binds the approved reply to its original route, and excludes bots",async()=>{
  const w=await world(),ana=await withAna(w);
  const words=text(11,8,"Still checking parts.");
  await w.hook(words);await w.hook(words);
  await w.hook({...text(12,8,"machine"),message:{...text(12,8,"machine").message,from:{is_bot:true}}});
  const receipts=w.sql.exec<{message:string;account:string;direction:string}>("SELECT * FROM correspondence");
  expect(receipts).toHaveLength(1);expect(receipts[0].direction).toBe("in");
  const reply=await w.people.ask({hatchling:"h_first",to:ana.id,text:"Thank you",replyTo:{account:receipts[0].account,message:receipts[0].message}});
  expect(reply.ok).toBe(true);
  expect(w.said(8)).toHaveLength(0);
  if(!reply.ok)throw Error(reply.error);
  await w.people.decide(reply.id,"send");
  expect(w.sql.exec<{direction:string}>("SELECT direction FROM correspondence ORDER BY seq").map(r=>r.direction)).toEqual(["in","out"]);
  expect(w.said(8)).toHaveLength(1);
});
