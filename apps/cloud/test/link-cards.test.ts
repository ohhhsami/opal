// A card in the owner's chat offers a private link to what it is about, when this cloud hosts links. plan/52-private-links.md.
import { describe, expect, it } from "vitest";
import { Phone } from "../src/channels/phone.ts";
import { telegram } from "../src/channels/telegram.ts";
import type { LinkMade, LinkWant } from "../src/links/links.ts";
import { migrateChannels } from "../src/store/channels.ts";
import { memoryDb } from "./db.ts";

const TOKEN = "123456789:AAExampleExampleExampleExampleExample";
const URL_MADE = "https://egg.example.workers.dev/l/abcdefghijklmnopqrstuvwxyz";
const over = { id: "ap_abc12345", at: "", run: "run_1", action: "Take over screen: a CAPTCHA", detail: "on the contact form", expiresAt: "", status: "waiting" as const };
const pressed = (update_id: number, data: string) => ({ update_id, callback_query: { id: `q${update_id}`, data, message: { message_id: 55, chat: { id: 7, type: "private" } } } });
const typed = (update_id: number, words: string) => ({ update_id, message: { message_id: update_id, chat: { id: 7, type: "private" }, text: words } });

async function world(links: { on: boolean; made?: LinkMade } | null) {
  const sql = memoryDb();
  migrateChannels(sql);
  const sent: { method: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const method = url.slice(url.lastIndexOf("/") + 1);
    sent.push({ method, body: JSON.parse(String(init.body)) });
    return Response.json({ ok: true, result: method === "getMe" ? { id: 42, username: "egg_test_bot" } : true });
  }) as unknown as typeof fetch;
  const adapter = telegram(fetcher);
  const wants: LinkWant[] = [];
  const decisions: string[] = [];
  const phone = new Phone({
    sql,
    seal: async (name, value) => ({ iv: name, ct: value }),
    open: async (name, sealed) => (sealed.iv === name ? sealed.ct : null),
    adapter: () => adapter,
    listeners: () => 1,
    nudge: () => undefined,
    wakeAt: async () => undefined,
    chat: async () => ({ ok: true }),
    decide: async (hatchling, approval, decision) => { decisions.push(`${hatchling}/${approval}/${decision}`); return { ok: true, action: over.action }; },
    now: () => new Date("2026-12-06T10:00:00Z"),
    ...(links ? { links: { on: () => links.on, make: async (want: LinkWant) => { wants.push(want); return links.made ?? { ok: true, url: URL_MADE }; } } } : {}),
  });
  await phone.connect("telegram", { token: TOKEN }, "https://egg.example.workers.dev");
  const secret = sent.find((s) => s.method === "setWebhook")!.body.secret_token as string;
  const hook = (update: unknown) => phone.hook("telegram", { url: "https://egg.example.workers.dev/channel/telegram", headers: { "x-telegram-bot-api-secret-token": secret }, body: JSON.stringify(update) });
  await hook(typed(1, phone.pair("telegram")!.code!));
  sent.length = 0;
  const buttons = () => (sent.find((s) => s.body.reply_markup)?.body.reply_markup.inline_keyboard[0] ?? []).map((b: any) => [b.text, b.callback_data]);
  const says = () => sent.filter((s) => s.method === "sendMessage").map((s) => s.body.text as string);
  return { phone, hook, sent, wants, decisions, buttons, says };
}

describe("a screen to take over, from the chat", () => {
  it("offers the link after the card's own answers, and no longer points at Opal", async () => {
    const w = await world({ on: true });
    await w.phone.approval("telegram", "h_prices", "Pip", over);
    expect(w.says()).toEqual(["Pip asks: Take over screen: a CAPTCHA\non the contact form"]);
    expect(w.buttons()).toEqual([["1 Done", "ap|h_prices|ap_abc12345|o"], ["2 Not done", "ap|h_prices|ap_abc12345|d"], ["3 Open screen", "ln|h_prices|ap_abc12345"]]);
  });

  it("sends the address when asked, and leaves the card to be answered", async () => {
    const w = await world({ on: true });
    await w.phone.approval("telegram", "h_prices", "Pip", over);
    await w.hook(pressed(20, "ln|h_prices|ap_abc12345"));
    expect(w.wants).toEqual([{ kind: "screen", hatchling: "h_prices", card: { channel: "telegram", hatchling: "h_prices", approval: "ap_abc12345", press: { message: "55" } } }]);
    expect(w.says().at(-1)).toBe(`Private link, 5 minutes:\n${URL_MADE}`);
    expect(w.decisions).toEqual([]);
    // Typing its number asks again; the card's own numbers still answer it.
    await w.hook(typed(21, "3"));
    expect(w.wants).toHaveLength(2);
    await w.hook(typed(22, "1"));
    expect(w.decisions).toEqual(["h_prices/ap_abc12345/once"]);
    // Answered: its link is no longer asked for.
    await w.hook(pressed(23, "ln|h_prices|ap_abc12345"));
    expect(w.wants).toHaveLength(2);
  });

  it("answers the card as Done when the owner is done on the screen", async () => {
    const w = await world({ on: true });
    await w.phone.approval("telegram", "h_prices", "Pip", over);
    await w.hook(pressed(20, "ln|h_prices|ap_abc12345"));
    const want = w.wants[0]!;
    if (want.kind !== "screen" || !want.card) throw new Error("no card");
    w.sent.length = 0;
    await w.phone.taken(want.card);
    expect(w.decisions).toEqual(["h_prices/ap_abc12345/once"]);
    expect(w.sent.map((s) => [s.method, s.body.text])).toEqual([["editMessageText", "Take over screen: a CAPTCHA: done"]]);
  });

  it("keeps the card as it was when this cloud hosts no links", async () => {
    for (const links of [null, { on: false }]) {
      const w = await world(links);
      await w.phone.approval("telegram", "h_prices", "Pip", over);
      expect(w.says()).toEqual(["Pip asks: Take over screen: a CAPTCHA\non the contact form\nOpen Pip's screen in Opal."]);
      expect(w.buttons().map((b: string[]) => b[0])).toEqual(["1 Done", "2 Not done"]);
      await w.hook(pressed(20, "ln|h_prices|ap_abc12345"));
      expect(w.wants).toEqual([]);
      expect(w.says().at(-1)).toBe("No link right now. Answer in Opal.");
    }
  });

  it("has no link on a card that is only a yes or a no", async () => {
    const w = await world({ on: true });
    await w.phone.approval("telegram", "h_prices", "Pip", { ...over, action: "sign in to example.com" });
    expect(w.buttons().map((b: string[]) => b[0])).toEqual(["1 Once", "2 Always", "3 Deny"]);
  });
});

describe("what Opal on the Mac asks, from the chat", () => {
  const ask = { id: "pr_1", title: "Remove 3 records", text: "Pip asks: Remove 3 records", options: ["Accept", "Decline"] };

  it("offers Opal on the card when the Mac says it is better looked at", async () => {
    const w = await world({ on: true });
    await w.phone.ask({ ...ask, link: true });
    expect(w.buttons()).toEqual([["1 Accept", "lo|pr_1|0"], ["2 Decline", "lo|pr_1|1"], ["3 Open in Opal", "ll|pr_1"]]);
    await w.hook(pressed(20, "ll|pr_1"));
    expect(w.wants).toEqual([{ kind: "opal", deep: "/?waiting=pr_1" }]);
    expect(w.says().at(-1)).toBe(`Private link, 5 minutes:\n${URL_MADE}`);
    expect(w.phone.answers()).toEqual([]);
    await w.hook(pressed(21, "lo|pr_1|0"));
    expect(w.phone.answers()).toEqual([{ id: "pr_1", option: 0, remark: "" }]);
  });

  it("offers none unless the Mac asked for one", async () => {
    const w = await world({ on: true });
    await w.phone.ask(ask);
    expect(w.buttons().map((b: string[]) => b[0])).toEqual(["1 Accept", "2 Decline"]);
  });

  it("says so when the Mac is asleep, or no link can be made", async () => {
    const asleep = await world({ on: true, made: { ok: false, reason: "asleep" } });
    await asleep.phone.ask({ ...ask, link: true });
    await asleep.hook(pressed(20, "ll|pr_1"));
    expect(asleep.says().at(-1)).toBe("My Mac is asleep. No link until it wakes.");
    const off = await world({ on: true, made: { ok: false, reason: "off" } });
    await off.hook(typed(30, "/link"));
    expect(off.says().at(-1)).toBe("No link right now. Answer in Opal.");
  });

  it("opens Opal itself on /link", async () => {
    const w = await world({ on: true });
    await w.hook(typed(30, "/link"));
    expect(w.wants).toEqual([{ kind: "opal", deep: "/" }]);
    expect(w.says()).toEqual([`Private link, 5 minutes:\n${URL_MADE}`]);
  });
});
