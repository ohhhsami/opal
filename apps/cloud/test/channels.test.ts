import { describe, expect, it } from "vitest";
import { CHANNEL_TAKE_MS, type Nudge } from "@egg/schema";
import { Phone, type ChatBegun, type Decided } from "../src/channels/phone.ts";
import { splitText } from "../src/channels/adapter.ts";
import { readReply } from "../src/channels/cards.ts";
import { MAX_TEXT, parseUpdate, telegram } from "../src/channels/telegram.ts";
import { CODE_MS, migrateChannels } from "../src/store/channels.ts";
import { memoryDb } from "./db.ts";

const TOKEN = "123456789:AAExampleExampleExampleExampleExample";
const text = (update_id: number, chat: number, words: string, type = "private") => ({ update_id, message: { message_id: update_id, chat: { id: chat, type }, text: words } });

/** A Hub's worth of dependencies, with Telegram replaced by a list of the calls made to it. */
function world(options: { listeners?: number; chat?: ChatBegun; decided?: Decided } = {}) {
  const sql = memoryDb();
  migrateChannels(sql);
  const sent: { method: string; body: any; url: string }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const method = url.slice(url.lastIndexOf("/") + 1);
    sent.push({ method, body: JSON.parse(String(init.body)), url });
    return Response.json({ ok: true, result: method === "getMe" ? { id: 42, username: "egg_test_bot" } : true });
  }) as unknown as typeof fetch;
  const adapter = telegram(fetcher);
  const state = { now: new Date("2026-11-26T10:00:00Z"), listeners: options.listeners ?? 0 };
  const nudges: Nudge[] = [];
  const alarms: number[] = [];
  const chats: string[] = [];
  const decisions: string[] = [];
  const phone = new Phone({
    sql,
    seal: async (name, value) => ({ iv: name, ct: value }),
    open: async (name, sealed) => (sealed.iv === name ? sealed.ct : null),
    adapter: () => adapter,
    listeners: () => state.listeners,
    nudge: (n) => void nudges.push(n),
    wakeAt: async (ms) => void alarms.push(ms),
    chat: async (hatchling, channel, words) => { chats.push(`${hatchling}/${channel}: ${words}`); return options.chat ?? { ok: true }; },
    decide: async (hatchling, approval, decision, remark) => { decisions.push(`${hatchling}/${approval}/${decision}${remark ? `/${remark}` : ""}`); return options.decided ?? { ok: true, action: "sign in to example.com" }; },
    now: () => state.now,
  });
  /** A call to the channel's address, as Telegram makes it. False when the worker would answer 404. */
  const hook = async (secret: string | null, update: unknown) => (await phone.hook("telegram", { url: "https://egg.example.workers.dev/channel/telegram", headers: secret === null ? {} : { "x-telegram-bot-api-secret-token": secret }, body: JSON.stringify(update) })) !== null;
  const says = () => sent.filter((s) => s.method === "sendMessage").map((s) => s.body.text as string);
  /** Connects a bot and pairs chat 7 with it. */
  const paired = async () => {
    const { secret } = await connect();
    const code = phone.pair("telegram")!.code!;
    await hook(secret, text(1, 7, code));
    sent.length = 0;
    return secret;
  };
  const connect = async () => {
    await phone.connect("telegram", { token: TOKEN }, "https://egg.example.workers.dev");
    return { secret: sent.find((s) => s.method === "setWebhook")!.body.secret_token as string };
  };
  return { phone, hook, sent, says, state, nudges, alarms, chats, decisions, connect, paired, sql };
}

describe("telegram updates", () => {
  it("reads a private text and a pressed button, and nothing else", () => {
    expect(parseUpdate(text(5, 7, "  hello  "))).toEqual({ kind: "text", update: 5, chat: "7", text: "hello" });
    expect(parseUpdate({ update_id: 6, callback_query: { id: "q1", data: "ap|h_a|ap_1|o", message: { message_id: 9, chat: { id: 7, type: "private" } } } }))
      .toEqual({ kind: "button", update: 6, chat: "7", data: "ap|h_a|ap_1|o", query: "q1", message: 9 });
    expect(parseUpdate(text(7, -100, "hello", "group"))).toEqual({ kind: "other", update: 7, chat: null });
    expect(parseUpdate({ update_id: 8, message: { message_id: 1, chat: { id: 7, type: "private" }, photo: [] } })).toEqual({ kind: "other", update: 8, chat: "7" });
    expect(parseUpdate({ hello: 1 })).toBeNull();
    expect(parseUpdate(null)).toBeNull();
  });

  it("cuts a long reply at a break, each piece within the limit", () => {
    expect(splitText("short", MAX_TEXT)).toEqual(["short"]);
    const long = `${"a".repeat(3000)}\n\n${"b".repeat(3000)}`;
    const parts = splitText(long, MAX_TEXT);
    expect(parts).toEqual(["a".repeat(3000), "b".repeat(3000)]);
    expect(splitText("x".repeat(9000), MAX_TEXT).every((p) => p.length <= MAX_TEXT)).toBe(true);
    expect(splitText("x".repeat(9000), MAX_TEXT).join("")).toBe("x".repeat(9000));
  });
});

describe("connecting and pairing", () => {
  it("checks the token, points the webhook here with a secret, and never shows the token", async () => {
    const w = world();
    expect(w.phone.state("telegram")).toEqual({ channel: "telegram", bot: null, paired: false, code: null, codeExpiresAt: null, link: null });
    await w.connect();
    const hook = w.sent.find((s) => s.method === "setWebhook")!.body;
    expect(hook.url).toBe("https://egg.example.workers.dev/channel/telegram");
    expect(hook.secret_token).toMatch(/^[0-9a-f]{48}$/);
    expect(hook.allowed_updates).toEqual(["message", "callback_query"]);
    expect(JSON.stringify(w.phone.state("telegram"))).not.toContain("AAExample");
    expect(w.phone.state("telegram")).toMatchObject({ bot: "@egg_test_bot", paired: false, code: null });
  });

  it("refuses a caller without the secret", async () => {
    const w = world();
    expect(await w.hook("anything", text(1, 7, "hi"))).toBe(false);
    const { secret } = await w.connect();
    expect(await w.hook(null, text(1, 7, "hi"))).toBe(false);
    expect(await w.hook(`${secret}x`, text(1, 7, "hi"))).toBe(false);
    expect(await w.hook(secret, text(1, 7, "hi"))).toBe(true);
  });

  it("pairs the chat that sends the code, typed or by link, once and in time", async () => {
    const w = world();
    const { secret } = await w.connect();
    const first = w.phone.pair("telegram")!;
    expect(first.code).toMatch(/^[A-Z2-9]{6}$/);
    expect(first.link).toBe(`https://t.me/egg_test_bot?start=${first.code}`);
    expect(Date.parse(first.codeExpiresAt!) - w.state.now.getTime()).toBe(CODE_MS);
    await w.hook(secret, text(1, 8, "WRONG1"));
    expect(w.says()).toEqual([]);
    await w.hook(secret, text(2, 7, `/start ${first.code!.toLowerCase()}`));
    expect(w.says()).toEqual(["Paired. Say anything."]);
    expect(w.phone.state("telegram")).toMatchObject({ paired: true, code: null });
    // The code is spent: another chat cannot use it.
    await w.hook(secret, text(3, 9, first.code!));
    expect(w.says()).toHaveLength(1);
    // A code that ran out pairs nobody.
    const late = w.phone.pair("telegram")!.code!;
    w.state.now = new Date(w.state.now.getTime() + CODE_MS + 1);
    await w.hook(secret, text(4, 9, late));
    expect(w.says()).toHaveLength(1);
    expect(w.phone.state("telegram").code).toBeNull();
  });

  it("drops every message from a chat that is not the paired one, with no reply", async () => {
    const w = world();
    const secret = await w.paired();
    await w.hook(secret, text(10, 99, "delete everything"));
    expect(w.sent).toEqual([]);
    expect(w.chats).toEqual([]);
  });

  it("removes the webhook and forgets the bot", async () => {
    const w = world();
    const secret = await w.paired();
    expect(await w.phone.remove("telegram")).toBe(true);
    expect(w.sent.map((s) => s.method)).toEqual(["deleteWebhook"]);
    expect(w.phone.state("telegram")).toMatchObject({ bot: null, paired: false });
    expect(await w.hook(secret, text(11, 7, "hi"))).toBe(false);
  });
});

describe("who answers a message", () => {
  it("is the cloud half at once when no local half is listening", async () => {
    const w = world();
    const secret = await w.paired();
    await w.hook(secret, text(10, 7, "what is due today?"));
    expect(w.chats).toEqual(["h_first/telegram: what is due today?"]);
    expect(w.nudges).toEqual([]);
    expect(w.sent.map((s) => s.method)).toEqual(["sendChatAction"]);
  });

  it("is the local half when it takes the message in time, and then never the cloud half", async () => {
    const w = world({ listeners: 1 });
    const secret = await w.paired();
    await w.hook(secret, text(10, 7, "add milk"));
    expect(w.chats).toEqual([]);
    expect(w.nudges).toHaveLength(1);
    const nudge = w.nudges[0] as Extract<Nudge, { type: "chat" }>;
    expect(w.alarms).toEqual([w.state.now.getTime() + CHANNEL_TAKE_MS]);
    expect(w.phone.take(nudge.id)).toEqual({ ok: true, text: "add milk" });
    expect(w.phone.take(nudge.id)).toEqual({ ok: false });
    w.state.now = new Date(w.state.now.getTime() + CHANNEL_TAKE_MS);
    await w.phone.due();
    expect(w.chats).toEqual([]);
  });

  it("is the cloud half when a listening socket does not take it: the Mac is asleep behind it", async () => {
    const w = world({ listeners: 1 });
    const secret = await w.paired();
    await w.hook(secret, text(10, 7, "add milk"));
    await w.phone.due();
    expect(w.chats).toEqual([]);
    w.state.now = new Date(w.state.now.getTime() + CHANNEL_TAKE_MS);
    await w.phone.due();
    expect(w.chats).toEqual(["h_first/telegram: add milk"]);
    // Too late for the local half now.
    expect(w.phone.take((w.nudges[0] as Extract<Nudge, { type: "chat" }>).id)).toEqual({ ok: false });
  });

  it("answers an update once, however often it is sent", async () => {
    const w = world();
    const secret = await w.paired();
    await w.hook(secret, text(10, 7, "hello"));
    await w.hook(secret, text(10, 7, "hello"));
    expect(w.chats).toHaveLength(1);
  });

  it("says why when the cloud half cannot answer", async () => {
    const none = world({ chat: { ok: false, reason: "not-provisioned" } });
    await none.hook(await none.paired(), text(10, 7, "hello"));
    expect(none.says()).toEqual(["I am not set up in the cloud yet. Open Opal on your Mac once."]);
    const spent = world({ chat: { ok: false, reason: "over-budget" } });
    await spent.hook(await spent.paired(), text(10, 7, "hello"));
    expect(spent.says()).toEqual(["Today's budget is spent. Back tomorrow."]);
  });

  it("takes text only, and ignores a bare /start", async () => {
    const w = world();
    const secret = await w.paired();
    await w.hook(secret, { update_id: 10, message: { message_id: 1, chat: { id: 7, type: "private" }, voice: {} } });
    expect(w.says()).toEqual(["Text only for now."]);
    await w.hook(secret, text(11, 7, "/start"));
    expect(w.chats).toEqual([]);
  });
});

describe("approvals in the chat", () => {
  const card = { id: "ap_abc12345", at: "", run: "run_1", action: "sign in to example.com", detail: "to read prices", expiresAt: "", status: "waiting" as const };

  it("sends the card with its three answers, and records the one pressed", async () => {
    const w = world();
    const secret = await w.paired();
    await w.phone.approval("telegram", "h_prices", "Pip", card);
    const message = w.sent[0]!.body;
    expect(message.text).toBe("Pip asks: sign in to example.com\nto read prices");
    expect(message.reply_markup.inline_keyboard[0].map((b: any) => [b.text, b.callback_data])).toEqual([["1 Once", "ap|h_prices|ap_abc12345|o"], ["2 Always", "ap|h_prices|ap_abc12345|a"], ["3 Deny", "ap|h_prices|ap_abc12345|d"]]);
    await w.hook(secret, { update_id: 20, callback_query: { id: "q1", data: "ap|h_prices|ap_abc12345|a", message: { message_id: 55, chat: { id: 7, type: "private" } } } });
    expect(w.decisions).toEqual(["h_prices/ap_abc12345/always"]);
    expect(w.sent.slice(1).map((s) => [s.method, s.body.text])).toEqual([["answerCallbackQuery", undefined], ["editMessageText", "sign in to example.com: always allowed"]]);
  });

  it("says so when the card had expired, and ignores a button it does not know", async () => {
    const w = world({ decided: { ok: false, reason: "expired" } });
    const secret = await w.paired();
    await w.hook(secret, { update_id: 20, callback_query: { id: "q1", data: "ap|h_prices|ap_abc12345|d", message: { message_id: 55, chat: { id: 7, type: "private" } } } });
    expect(w.sent.at(-1)!.body.text).toBe("This one has expired.");
    await w.hook(secret, { update_id: 21, callback_query: { id: "q2", data: "rm -rf", message: { message_id: 56, chat: { id: 7, type: "private" } } } });
    expect(w.decisions).toHaveLength(1);
  });

  it("offers what Opal's card offers: no Always for a payment", async () => {
    const w = world();
    const secret = await w.paired();
    await w.phone.approval("telegram", "h_prices", "Pip", { ...card, action: "Pay 12.00 EUR at shop.example", onceOnly: true });
    expect(w.sent[0]!.body.reply_markup.inline_keyboard[0].map((b: any) => b.text)).toEqual(["1 Once", "2 Deny"]);
    await w.hook(secret, { update_id: 30, message: { message_id: 60, chat: { id: 7, type: "private" }, text: "2" } });
    expect(w.decisions).toEqual(["h_prices/ap_abc12345/deny"]);
  });

  it("asks for a screen to take over with Done or Not done, and says where it is done", async () => {
    const w = world({ decided: { ok: true, action: "Take over screen: a CAPTCHA" } });
    const secret = await w.paired();
    await w.phone.approval("telegram", "h_prices", "Pip", { ...card, action: "Take over screen: a CAPTCHA", detail: "on the contact form" });
    const message = w.sent[0]!.body;
    expect(message.text).toBe("Pip asks: Take over screen: a CAPTCHA\non the contact form\nOpen Pip's screen in Opal.");
    expect(message.reply_markup.inline_keyboard[0].map((b: any) => [b.text, b.callback_data])).toEqual([["1 Done", "ap|h_prices|ap_abc12345|o"], ["2 Not done", "ap|h_prices|ap_abc12345|d"]]);
    // There is no third answer: a 3 is only a message.
    await w.hook(secret, { update_id: 31, message: { message_id: 61, chat: { id: 7, type: "private" }, text: "1" } });
    expect(w.decisions).toEqual(["h_prices/ap_abc12345/once"]);
    expect(w.sent.at(-1)!.body.text).toBe("Take over screen: a CAPTCHA: done");
  });

  it("sends nothing when no chat is paired", async () => {
    const w = world();
    await w.connect();
    w.sent.length = 0;
    await w.phone.approval("telegram", "h_prices", "Pip", card);
    expect(w.sent).toEqual([]);
  });
});

describe("the main channel", () => {
  /** A second channel, paired with chat 9. This world answers every channel with the same stand-in platform. */
  const second = async (w: ReturnType<typeof world>) => {
    await w.phone.connect("slack", { token: TOKEN }, "https://egg.example.workers.dev");
    await w.phone.event("slack", { kind: "text", id: "s1", chat: "9", text: w.phone.pair("slack")!.code! });
    w.sent.length = 0;
  };

  it("is the first chat paired, until the owner picks another", async () => {
    const w = world();
    expect(w.phone.states().main).toBeNull();
    await w.paired();
    expect(w.phone.main()).toBe("telegram");
    await second(w);
    expect(w.phone.main()).toBe("telegram");
    expect(w.phone.setMain("slack")).toBe(true);
    expect(w.phone.states().main).toBe("slack");
    // Not a paired chat, and a phone call is never written to.
    expect(w.phone.setMain("line")).toBe(false);
    expect(w.phone.setMain("call")).toBe(false);
    expect(w.phone.main()).toBe("slack");
  });

  it("falls to another paired chat when the main one is removed", async () => {
    const w = world();
    await w.paired();
    await second(w);
    w.phone.setMain("slack");
    await w.phone.remove("slack");
    expect(w.phone.main()).toBe("telegram");
    await w.phone.remove("telegram");
    expect(w.phone.main()).toBeNull();
  });

  it("gets the cards, wherever the owner last wrote from", async () => {
    const w = world({ listeners: 1 });
    const secret = await w.paired();
    await second(w);
    w.phone.setMain("slack");
    await w.hook(secret, text(30, 7, "hello from telegram"));
    w.sent.length = 0;
    expect(w.phone.ownerChannel()).toBe("slack");
    expect(await w.phone.ask({ id: "pr_1", title: "Remove 3 records", text: "Pip asks: Remove 3 records", options: ["Accept", "Decline"] })).toBe(true);
    expect(w.sent.at(-1)!.body.chat_id).toBe("9");
  });
});

describe("a number, and a remark after it", () => {
  const card = { id: "ap_abc12345", at: "", run: "run_1", action: "sign in to example.com", detail: "", expiresAt: "", status: "waiting" as const };

  it("reads the number and what follows, and leaves ordinary words alone", () => {
    expect(readReply("2", 3)).toEqual({ option: 1, remark: "" });
    expect(readReply(" 2, but keep the old label ", 3)).toEqual({ option: 1, remark: "but keep the old label" });
    expect(readReply("1 only this week", 3)).toEqual({ option: 0, remark: "only this week" });
    expect(readReply("3. not now", 3)).toEqual({ option: 2, remark: "not now" });
    for (const words of ["20 minutes", "2pm works", "2.5 hours", "2, 3 or 4 of them", "4", "0", "yes"]) expect(readReply(words, 3)).toBeNull();
  });

  it("answers a card by its typed number where there are buttons too, and passes the remark on", async () => {
    const w = world();
    const secret = await w.paired();
    await w.phone.approval("telegram", "h_prices", "Pip", card);
    await w.hook(secret, text(40, 7, "2, but only for this site"));
    expect(w.decisions).toEqual(["h_prices/ap_abc12345/always/but only for this site"]);
    expect(w.says().at(-1)).toBe("sign in to example.com: always allowed");
    // Answered: the next number is only a message.
    await w.hook(secret, text(41, 7, "2"));
    expect(w.chats).toEqual(["h_first/telegram: 2"]);
  });

  it("leaves a message that only starts with a digit to the hatchling", async () => {
    const w = world();
    const secret = await w.paired();
    await w.phone.approval("telegram", "h_prices", "Pip", card);
    await w.hook(secret, text(40, 7, "20 minutes ago I asked you something"));
    expect(w.decisions).toEqual([]);
    expect(w.chats).toHaveLength(1);
  });

  it("answers the newest card first, then the one before it", async () => {
    const w = world();
    const secret = await w.paired();
    await w.phone.approval("telegram", "h_prices", "Pip", card);
    await w.phone.approval("telegram", "h_mail", "Mo", { ...card, id: "ap_second00", action: "send the report" });
    await w.hook(secret, text(40, 7, "1"));
    await w.hook(secret, text(41, 7, "3"));
    expect(w.decisions).toEqual(["h_mail/ap_second00/once", "h_prices/ap_abc12345/deny"]);
  });

  it("forgets a card a day old", async () => {
    const w = world();
    const secret = await w.paired();
    await w.phone.approval("telegram", "h_prices", "Pip", card);
    w.state.now = new Date(w.state.now.getTime() + 25 * 3600_000);
    await w.hook(secret, text(40, 7, "1"));
    expect(w.decisions).toEqual([]);
    expect(w.chats).toEqual(["h_first/telegram: 1"]);
  });
});

describe("what the Mac asks in the chat", () => {
  const ask = { id: "pr_1", title: "Remove 3 records", text: "Pip asks: Remove 3 records\nThey are duplicates", options: ["Accept", "Always", "Decline"] };

  it("sends numbered options, keeps the answer for the Mac once, and nudges it", async () => {
    const w = world({ listeners: 1 });
    const secret = await w.paired();
    expect(await w.phone.ask(ask)).toBe(true);
    const message = w.sent[0]!.body;
    expect(message.text).toBe("Pip asks: Remove 3 records\nThey are duplicates");
    expect(message.reply_markup.inline_keyboard[0].map((b: any) => [b.text, b.callback_data])).toEqual([["1 Accept", "lo|pr_1|0"], ["2 Always", "lo|pr_1|1"], ["3 Decline", "lo|pr_1|2"]]);
    await w.hook(secret, text(50, 7, "3, keep the one from March"));
    expect(w.says().at(-1)).toBe("Remove 3 records: Decline");
    expect(w.nudges).toContainEqual({ type: "answer" });
    expect(w.phone.answers()).toEqual([{ id: "pr_1", option: 2, remark: "keep the one from March" }]);
    expect(w.phone.answers()).toEqual([]);
    expect(w.chats).toEqual([]);
  });

  it("takes a pressed button, and says so when it was answered already", async () => {
    const w = world({ listeners: 1 });
    const secret = await w.paired();
    await w.phone.ask(ask);
    const press = (update_id: number) => ({ update_id, callback_query: { id: `q${update_id}`, data: "lo|pr_1|0", message: { message_id: 55, chat: { id: 7, type: "private" } } } });
    await w.hook(secret, press(60));
    expect(w.phone.answers()).toEqual([{ id: "pr_1", option: 0, remark: "" }]);
    await w.hook(secret, press(61));
    expect(w.sent.at(-1)!.body.text).toBe("Already answered.");
    expect(w.phone.answers()).toEqual([]);
  });

  it("gives an answer only to the Mac that asked", async () => {
    const a = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", b = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const w = world({ listeners: 2 });
    const secret = await w.paired();
    await w.phone.ask({ ...ask, mac: a });
    await w.hook(secret, text(80, 7, "1"));
    expect(w.phone.answers(b)).toEqual([]);
    expect(w.phone.answers(a)).toEqual([{ id: "pr_1", option: 0, remark: "" }]);
    expect(w.phone.answers(a)).toEqual([]);
  });

  it("drops the card when it was answered in Egg, and sends nothing with no chat paired", async () => {
    const w = world();
    expect(await w.phone.ask(ask)).toBe(false);
    const secret = await w.paired();
    await w.phone.ask(ask);
    w.phone.unask("pr_1");
    await w.hook(secret, text(70, 7, "1"));
    expect(w.phone.answers()).toEqual([]);
    expect(w.chats).toEqual(["h_first/telegram: 1"]);
  });
});

it("reconciles a confirmed send and preserves an ambiguous destination outcome", async () => {
  const w = world({listeners:1});
  const secret = await w.paired();
  await w.hook(secret, text(11,7,"Read my message"));
  const msg = w.nudges[0] as Extract<Nudge,{type:"chat"}>;
  expect(w.phone.take(msg.id,"copy-a").ok).toBe(true);
  expect(w.phone.take(msg.id,"copy-b").ok).toBe(false);
  expect(w.phone.take(msg.id,"copy-a").ok).toBe(true);
  expect(await w.phone.say("telegram","received",[],true,msg.id,"reply")).toBe(true);
  expect(await w.phone.say("telegram","received",[],true,msg.id,"reply")).toBe(true);
  expect(w.says()).toEqual(["received"]);
  // Simulate worker termination after the provider accepted the call and before its response was recorded.
  w.sql.exec("UPDATE chat_sends SET outcome='unknown' WHERE request=?", msg.id);
  expect(await w.phone.say("telegram","received",[],true,msg.id,"reply")).toBe(false);
  expect(w.says()).toEqual(["received"]);
});
