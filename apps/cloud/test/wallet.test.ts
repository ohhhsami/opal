// The wallet (plan/44-wallet.md): the card is checked and sealed, a payment must fit the limits, the owner answers
// Once or Deny only, and the card is typed in once, through the machine's input, never shown.
import { describe, expect, it } from "vitest";
import { luhn, walletCardOf, type Approval, type WalletPut } from "@egg/schema";
import type { Core } from "../src/core.ts";
import { payCall } from "../src/inside-pay.ts";
import { decide, requestApproval } from "../src/store/approvals.ts";
import { startRun } from "../src/store/runs.ts";
import { Wallet } from "../src/wallet/wallet.ts";
import { memoryDb } from "./db.ts";

// Published test numbers, not real cards.
const CARD: WalletPut = { number: "4242 4242 4242 4242", expiry: "12/30", cvc: "123", name: "Sam Owner", postcode: "75011", currency: "eur", perPurchase: 50, perMonth: 120 };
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

  it("is sealed, and only its brand, last four, expiry and limits are ever shown", async () => {
    const { w, sealed } = wallet();
    const state = await w.put(CARD);
    expect(state).toEqual({ card: { brand: "Visa", last4: "4242", expiry: "12/30", currency: "EUR", perPurchase: 50, perMonth: 120 }, spent: 0, payments: [] });
    expect(JSON.parse(sealed[0]!)).toEqual({ number: "4242424242424242", month: "12", year: "2030", cvc: "123", name: "Sam Owner", postcode: "75011" });
    expect(JSON.stringify(state)).not.toContain("123\"");
    expect(w.remove().card).toBeNull();
  });
});

describe("a payment", () => {
  it("must have a card, the card's currency, and fit one purchase and the month", async () => {
    const { w } = wallet();
    expect(w.check(10, "EUR")).toBe("There is no card. The owner adds one in Settings, Wallet.");
    await w.put(CARD);
    expect(w.check(10, "USD")).toContain("The card pays in EUR");
    expect(w.check(50.01, "EUR")).toContain("Over the most for one purchase, 50.00 EUR");
    expect(w.check(50, "EUR")).toBeNull();
    for (const [approval, amount] of [["ap_1", 50], ["ap_2", 45]] as const) {
      w.ask({ hatchling: "h_shop", by: "Pip", approval, shop: "Shop", what: "Boxes", amount, currency: "EUR" });
      expect(await w.open("h_shop", approval)).toHaveProperty("card");
    }
    expect(w.state().spent).toBe(95);
    expect(w.check(30, "EUR")).toBe("Over what is left this month, 25.00 EUR. Tell the owner.");
  });

  it("opens the card once per payment, for its own hatchling only, and a failed fill does not count", async () => {
    const { w } = wallet();
    await w.put(CARD);
    w.ask({ hatchling: "h_shop", by: null, approval: "ap_1", shop: "Shop", what: "", amount: 20, currency: "EUR" });
    expect(await w.open("h_other", "ap_1")).toEqual({ error: "No such payment" });
    const opened = await w.open("h_shop", "ap_1");
    expect("card" in opened && opened.card.number).toBe("4242424242424242");
    expect(await w.open("h_shop", "ap_1")).toEqual({ error: "This payment is filled already" });
    w.settle("h_shop", "ap_1", "failed", "No card form");
    expect(w.state()).toMatchObject({ spent: 0, payments: [{ state: "failed", note: "No card form" }] });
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
    walletCheck: (a: number, c: string) => w.check(a, c), paymentAsk: (x: Parameters<Wallet["ask"]>[0]) => w.ask(x),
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
    expect(await p.pay({ amount: 23.5, currency: "eur", shop: "Box Shop", what: "Two boxes" })).toMatchObject({ ok: false, ask: { action: "Pay 23.50 EUR at Box Shop", detail: "Two boxes", onceOnly: true } });
    const id = p.cards[0]!.id;
    expect(await p.pay({ approval: id })).toMatchObject({ ask: { status: "waiting" } });
    expect(p.machine).toHaveLength(0);
    decide(p.sql, id, "once", NOW);
    expect(await p.pay({ approval: id })).toEqual({ ok: true, filled: "Filled: card number, expiry, security code" });
    expect(p.machine).toHaveLength(1);
    expect(p.machine[0]!.command.join(" ")).not.toContain("4242");
    expect(JSON.parse(p.machine[0]!.stdin!)).toMatchObject({ number: "4242424242424242", cvc: "123" });
    expect(await p.pay({ approval: id })).toEqual({ ok: false, error: "That payment was filled already. Ask again for another." });
    expect(p.w.state()).toMatchObject({ spent: 23.5, payments: [{ state: "filled", by: "Pip", shop: "Box Shop" }] });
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
    expect(p.w.state()).toMatchObject({ spent: 0, payments: [{ state: "failed" }] });
  });
});
