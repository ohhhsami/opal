// The wallet (plan/44-wallet.md): the card is checked and sealed, a payment must fit the limits, the owner answers
// Once or Deny only, and the card is typed in once, through the machine's input, never shown.
import { describe, expect, it } from "vitest";
import { luhn, otherCards, walletCardOf, type Approval, type WalletPut } from "@egg/schema";
import type { Core } from "../src/core.ts";
import { payCall } from "../src/inside-pay.ts";
import { decide, requestApproval } from "../src/store/approvals.ts";
import { startRun } from "../src/store/runs.ts";
import { Wallet } from "../src/wallet/wallet.ts";
import { memoryDb } from "./db.ts";

// Published test numbers, not real cards.
const CARD: WalletPut = { number: "4242 4242 4242 4242", expiry: "12/30", cvc: "123", name: "Sam Owner", postcode: "75011", currency: "eur", perPurchase: 50, perMonth: 120, note: "" };
const SECOND: WalletPut = { ...CARD, number: "5555 5555 5555 4444", currency: "usd", perPurchase: 20, perMonth: 40, note: "  Apps and   subscriptions " };
const idOf = (w: Wallet, last4: string): string => w.cards().find((c) => c.last4 === last4)!.id;
const NOW = new Date("2026-12-04T10:00:00Z");

function wallet(now = NOW) {
  const sealed: string[] = [];
  const w = new Wallet({
    sql: memoryDb(),
    seal: async (name, value) => { sealed.push(value); return { iv: name, ct: `sealed:${sealed.length - 1}` }; },
    open: async (name, s) => (s.iv === name ? sealed[Number(s.ct.split(":")[1])] ?? null : null),
    now: () => now,
  });
  return { w, sealed };
}

describe("the card", () => {
  it("is checked before it is kept", () => {
    expect(luhn("4242424242424242")).toBe(true);
    expect(luhn("4242424242424241")).toBe(false);
    expect(walletCardOf({ ...CARD, number: "4242 4242 4242 4241" }, NOW)).toEqual({ error: "Card number does not look right" });
    expect(walletCardOf({ ...CARD, expiry: "13/30" }, NOW)).toEqual({ error: "Expiry is MM/YY" });
    expect(walletCardOf({ ...CARD, expiry: "11/26" }, NOW)).toEqual({ error: "The card has expired" });
    expect(walletCardOf({ ...CARD, expiry: "12/26" }, NOW)).not.toHaveProperty("error");
    expect(walletCardOf({ ...CARD, cvc: "12" }, NOW)).toEqual({ error: "Security code is 3 or 4 digits" });
    expect(walletCardOf({ ...CARD, currency: "euro" }, NOW)).toEqual({ error: "Currency is three letters, like EUR" });
    expect(walletCardOf({ ...CARD, perPurchase: 200 }, NOW)).toEqual({ error: "One purchase cannot be more than a month" });
  });

  it("is sealed, and only its brand, last four, expiry, note and limits are ever shown", async () => {
    const { w, sealed } = wallet();
    const state = await w.put(CARD);
    expect(state).toEqual({ cards: [{ id: expect.stringMatching(/^card_/), brand: "Visa", last4: "4242", expiry: "12/30", note: "", currency: "EUR", perPurchase: 50, perMonth: 120, spent: 0 }], payments: [] });
    expect(JSON.parse(sealed[0]!)).toEqual({ number: "4242424242424242", month: "12", year: "2030", cvc: "123", name: "Sam Owner", postcode: "75011" });
    expect(JSON.stringify(state)).not.toContain("123\"");
    expect(w.remove(idOf(w, "4242")).cards).toEqual([]);
  });

  it("can be several, each with a note on what it is for, changed without typing the card again", async () => {
    const { w } = wallet();
    await w.put(CARD);
    expect(await w.put(SECOND)).toMatchObject({ cards: [{ last4: "4242" }, { brand: "Mastercard", last4: "4444", note: "Apps and subscriptions", currency: "USD" }] });
    expect(await w.put(CARD)).toEqual({ error: "A card ending 4242 is there already. Change it, or remove it first" });
    expect(w.edit(idOf(w, "4242"), { note: "Groceries", currency: "eur", perPurchase: 80, perMonth: 300 })).toMatchObject({ cards: [{ last4: "4242", note: "Groceries", perPurchase: 80 }, { last4: "4444" }] });
    expect(w.edit(idOf(w, "4242"), { note: "", currency: "EUR", perPurchase: 400, perMonth: 300 })).toEqual({ error: "One purchase cannot be more than a month" });
    expect(w.edit("card_none", { note: "", currency: "EUR", perPurchase: 1, perMonth: 1 })).toEqual({ error: "No such card" });
    expect(w.remove(idOf(w, "4242")).cards.map((c) => c.last4)).toEqual(["4444"]);
  });
});

describe("a payment", () => {
  it("must have a card, the card's currency, and fit one purchase and the month", async () => {
    const { w } = wallet();
    expect(w.choose(10, "EUR", "")).toEqual({ error: "There is no card. The owner adds one in Settings, Wallet." });
    await w.put(CARD);
    const id = idOf(w, "4242");
    expect(w.choose(10, "USD", "")).toMatchObject({ error: expect.stringContaining("Visa 4242 pays in EUR") });
    expect(w.choose(50.01, "EUR", "")).toMatchObject({ error: expect.stringContaining("Over the most for one purchase with Visa 4242, 50.00 EUR") });
    expect(w.choose(50, "EUR", "")).toEqual({ id, label: "Visa 4242" });
    for (const [approval, amount] of [["ap_1", 50], ["ap_2", 45]] as const) {
      w.ask({ hatchling: "h_shop", by: "Pip", approval, card: id, shop: "Shop", what: "Boxes", amount, currency: "EUR" });
      expect(await w.open("h_shop", approval)).toHaveProperty("card");
    }
    expect(w.cards()[0]!.spent).toBe(95);
    expect(w.choose(30, "EUR", "4242")).toEqual({ error: "Over what is left this month on Visa 4242, 25.00 EUR. Tell the owner." });
  });

  it("with several cards, names one, and each card keeps its own month", async () => {
    const { w } = wallet();
    await w.put({ ...CARD, note: "Groceries" });
    await w.put(SECOND);
    const many = w.choose(10, "EUR", "");
    expect("error" in many && many.error).toBe("Several cards. Name one with --card <last four>, by what each is for:\n  Visa 4242: EUR, up to 50.00 a purchase. For: Groceries\n  Mastercard 4444: USD, up to 20.00 a purchase. For: Apps and subscriptions");
    expect(w.choose(10, "USD", "1111")).toMatchObject({ error: expect.stringContaining("No card 1111. The cards:") });
    expect(w.choose(10, "USD", "Mastercard 4444")).toEqual({ id: idOf(w, "4444"), label: "Mastercard 4444" });
    w.ask({ hatchling: "h_shop", by: null, approval: "ap_1", card: idOf(w, "4444"), shop: "App store", what: "", amount: 15, currency: "USD" });
    await w.open("h_shop", "ap_1");
    expect(w.cards().map((c) => c.spent)).toEqual([0, 15]);
    expect(w.state().payments[0]).toMatchObject({ card: "Mastercard 4444", state: "filled" });
    w.ask({ hatchling: "h_shop", by: null, approval: "ap_2", card: idOf(w, "4444"), shop: "App store", what: "", amount: 5, currency: "USD" });
    w.remove(idOf(w, "4444"));
    expect(await w.open("h_shop", "ap_2")).toEqual({ error: "That card was removed. Ask again with another." });
    expect(w.state().payments[0]).toMatchObject({ card: "Mastercard 4444", state: "failed" });
  });

  it("opens the card once per payment, for its own hatchling only, and a failed fill does not count", async () => {
    const { w } = wallet();
    await w.put(CARD);
    w.ask({ hatchling: "h_shop", by: null, approval: "ap_1", card: idOf(w, "4242"), shop: "Shop", what: "", amount: 20, currency: "EUR" });
    expect(await w.open("h_other", "ap_1")).toEqual({ error: "No such payment" });
    const opened = await w.open("h_shop", "ap_1");
    expect("card" in opened && opened.card.number).toBe("4242424242424242");
    expect(await w.open("h_shop", "ap_1")).toEqual({ error: "This payment is filled already" });
    w.settle("h_shop", "ap_1", "failed", "No card form");
    expect(w.state()).toMatchObject({ cards: [{ spent: 0 }], payments: [{ state: "failed", note: "No card form" }] });
  });
});

describe("the card a payment raises", () => {
  it("is answered Once or Deny only, wherever it is answered, and never by a rule", () => {
    const sql = memoryDb();
    const ask = () => requestApproval(sql, { run: "run_1", action: "Pay 20.00 EUR at Shop", detail: "Boxes", scheduled: false }, NOW);
    const card = ask();
    expect(card).toMatchObject({ status: "waiting", onceOnly: true });
    expect(decide(sql, card.id, "always", NOW)).toMatchObject({ ok: true, approval: { status: "once" } });
    expect(ask().status).toBe("waiting");
    expect(requestApproval(sql, { run: "run_1", action: "Use Gmail", detail: "", scheduled: false }, NOW)).not.toHaveProperty("onceOnly");
  });
});

/** A hatchling's object with a run going, its Hub's wallet the real one, and a machine that records what it was handed. */
async function paying(typed: { code: number; out: string; err: string } = { code: 0, out: "Filled: card number, expiry, security code", err: "" }) {
  const { w } = wallet();
  await w.put(CARD);
  const sql = memoryDb();
  startRun(sql, { id: "run_1", trigger: "manual", task: "Buy boxes", base_commit: null }, NOW);
  sql.exec(`UPDATE runs SET status = 'running' WHERE id = 'run_1'`);
  const hub = {
    walletCheck: (a: number, c: string, n: string) => w.choose(a, c, n), paymentAsk: (x: Parameters<Wallet["ask"]>[0]) => w.ask(x),
    payment: (h: string, a: string) => w.find(h, a), walletOpen: (h: string, a: string) => w.open(h, a),
    paymentSettle: (h: string, a: string, s: Parameters<Wallet["settle"]>[2], n: string | null) => w.settle(h, a, s, n),
  };
  const machine: { command: string[]; stdin?: string }[] = [];
  const core = {
    id: "h_shop", sql, env: { HUB: { getByName: () => hub } }, log: () => undefined,
    identity: () => ({ hatchling: { name: "Pip" } }),
    machine: { run: async (command: string[], o: { stdin?: string }) => { machine.push({ command, stdin: o.stdin }); return typed; } },
  } as unknown as Core;
  const cards: Approval[] = [];
  const ask = (action: string, detail: string) => { const c = requestApproval(sql, { run: "run_1", action, detail, scheduled: false }, NOW); cards.push(c); return c; };
  return { w, sql, cards, machine, pay: (body: Record<string, unknown>) => payCall(core, ask, body) };
}

describe("paying from a run", () => {
  it("asks with the amount and shop, then hands the card to the machine on its input only, once", async () => {
    const p = await paying();
    expect(await p.pay({ amount: 23.5, currency: "eur", shop: "Box Shop", what: "Two boxes" })).toMatchObject({ ok: false, ask: { action: "Pay 23.50 EUR at Box Shop with Visa 4242", detail: "Two boxes", onceOnly: true } });
    const id = p.cards[0]!.id;
    expect(await p.pay({ approval: id })).toMatchObject({ ask: { status: "waiting" } });
    expect(p.machine).toHaveLength(0);
    decide(p.sql, id, "once", NOW);
    expect(await p.pay({ approval: id })).toEqual({ ok: true, filled: "Filled: card number, expiry, security code" });
    expect(p.machine).toHaveLength(1);
    expect(p.machine[0]!.command.join(" ")).not.toContain("4242");
    expect(JSON.parse(p.machine[0]!.stdin!)).toMatchObject({ number: "4242424242424242", cvc: "123" });
    expect(await p.pay({ approval: id })).toEqual({ ok: false, error: "That payment was filled already. Ask again for another." });
    expect(p.w.state()).toMatchObject({ cards: [{ spent: 23.5 }], payments: [{ state: "filled", by: "Pip", card: "Visa 4242", shop: "Box Shop" }] });
  });

  it("refuses before asking when it does not fit, and records a deny", async () => {
    const p = await paying();
    expect(await p.pay({ amount: 80, currency: "EUR", shop: "Shop" })).toMatchObject({ ok: false, error: expect.stringContaining("Over the most for one purchase") });
    expect(p.cards).toHaveLength(0);
    await p.pay({ amount: 10, currency: "EUR", shop: "Shop" });
    decide(p.sql, p.cards[0]!.id, "deny", NOW, "Too dear");
    expect(await p.pay({ approval: p.cards[0]!.id })).toEqual({ ok: false, error: "denied\nThe owner added: Too dear" });
    expect(p.machine).toHaveLength(0);
    expect(p.w.state().payments[0]!.state).toBe("denied");
  });

  it("a checkout with no card form fails the payment, which then does not count", async () => {
    const p = await paying({ code: 3, out: "", err: "No card form on the open pages. Open the checkout's card form, then ask again with egg-pay." });
    await p.pay({ amount: 10, currency: "EUR", shop: "Shop" });
    decide(p.sql, p.cards[0]!.id, "once", NOW);
    expect(await p.pay({ approval: p.cards[0]!.id })).toEqual({ ok: false, error: "No card form on the open pages. Open the checkout's card form, then ask again with egg-pay." });
    expect(p.w.state()).toMatchObject({ cards: [{ spent: 0 }], payments: [{ state: "failed" }] });
  });
});

describe("a card the shop keeps", () => {
  it("is found wherever it is named, and the wallet's own are not", () => {
    const wallet = [{ last4: "4827" }];
    expect(otherCards("Yes, pay with Visa 0002", wallet)).toEqual(["0002"]);
    expect(otherCards("Payment method selected: VISA ending 0002. Saved card at checkout is Visa *0002", wallet)).toEqual(["0002"]);
    expect(otherCards("card ending in 1111, or •••• 2222, or xxxx3333", wallet)).toEqual(["1111", "2222", "3333"]);
    expect(otherCards("Yes, pay with Mastercard 4827", wallet)).toEqual([]);
    expect(otherCards("3M sponge, 4 pcs, S$7.27, delivery by 8 Dec 2026", wallet)).toEqual([]);
    expect(otherCards("Visa 0002", [])).toEqual(["0002"]);
  });
});
