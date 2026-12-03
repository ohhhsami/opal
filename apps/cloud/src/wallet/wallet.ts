// The wallet, for the Hub (plan/44-wallet.md). It keeps the card sealed, checks a payment against the limits, and
// opens the card only to type it into a checkout the owner said Once to. Its object decides whether a run may ask.
import { cardBrand, round, shortId, walletCardOf, type Payment, type PaymentAsk, type PaymentState, type WalletCard, type WalletPut, type WalletShown, type WalletState } from "@egg/schema";
import type { Sql } from "../store/sql.ts";
import type { Sealed } from "../vault-crypto.ts";
import { addPayment, dropCard, getCard, listPayments, migrateWallet, paymentFor, putCard, setPayment, spentIn } from "./store.ts";

export type WalletDeps = {
  sql: Sql;
  seal(name: string, value: string): Promise<Sealed>;
  open(name: string, sealed: Sealed): Promise<string | null>;
  now(): Date;
};

const SEAL = "wallet:card";

export class Wallet {
  readonly #d: WalletDeps;
  constructor(deps: WalletDeps) {
    this.#d = deps;
    migrateWallet(deps.sql);
  }

  state(): WalletState {
    const card = getCard(this.#d.sql)?.shown ?? null;
    return { card, spent: card ? spentIn(this.#d.sql, card.currency, this.#d.now()) : 0, payments: listPayments(this.#d.sql) };
  }

  async put(input: WalletPut): Promise<WalletState | { error: string }> {
    const made = walletCardOf(input, this.#d.now());
    if ("error" in made) return made;
    const shown: WalletShown = {
      brand: cardBrand(made.card.number), last4: made.card.number.slice(-4), expiry: `${made.card.month}/${made.card.year.slice(-2)}`,
      currency: made.currency, perPurchase: made.perPurchase, perMonth: made.perMonth,
    };
    putCard(this.#d.sql, shown, await this.#d.seal(SEAL, JSON.stringify(made.card)), this.#d.now());
    return this.state();
  }

  remove(): WalletState {
    dropCard(this.#d.sql);
    return this.state();
  }

  /** Why this payment cannot be made, in a run's words, or null when it fits. */
  check(amount: number, currency: string): string | null {
    const card = getCard(this.#d.sql)?.shown;
    if (!card) return "There is no card. The owner adds one in Settings, Wallet.";
    if (currency !== card.currency) return `The card pays in ${card.currency}. Choose ${card.currency} at the checkout, or tell the owner.`;
    if (amount > card.perPurchase) return `Over the most for one purchase, ${card.perPurchase.toFixed(2)} ${card.currency}. Tell the owner.`;
    const left = round(card.perMonth - spentIn(this.#d.sql, currency, this.#d.now()));
    if (amount > left) return `Over what is left this month, ${Math.max(0, left).toFixed(2)} ${card.currency}. Tell the owner.`;
    return null;
  }

  ask(ask: PaymentAsk): Payment {
    return addPayment(this.#d.sql, `pay_${shortId()}`, ask, this.#d.now());
  }

  find(hatchling: string, approval: string): Payment | null {
    return paymentFor(this.#d.sql, hatchling, approval);
  }

  /**
   * The card, for the one fill the owner said Once to. The payment counts toward the month from here, so the
   * limits are checked again. Only once per payment.
   */
  async open(hatchling: string, approval: string): Promise<{ card: WalletCard; payment: Payment } | { error: string }> {
    const payment = paymentFor(this.#d.sql, hatchling, approval);
    if (!payment) return { error: "No such payment" };
    if (payment.state !== "asked") return { error: `This payment is ${payment.state} already` };
    const wrong = this.check(payment.amount, payment.currency);
    if (wrong) {
      setPayment(this.#d.sql, payment.id, "failed", wrong, this.#d.now());
      return { error: wrong };
    }
    const row = getCard(this.#d.sql);
    const text = row ? await this.#d.open(SEAL, row.sealed) : null;
    if (!text) return { error: "There is no card. The owner adds one in Settings, Wallet." };
    if (!setPayment(this.#d.sql, payment.id, "filled", null, this.#d.now())) return { error: "This payment moved on already" };
    return { card: JSON.parse(text) as WalletCard, payment: { ...payment, state: "filled" } };
  }

  settle(hatchling: string, approval: string, state: PaymentState, note: string | null): void {
    const payment = paymentFor(this.#d.sql, hatchling, approval);
    if (payment) setPayment(this.#d.sql, payment.id, state, note?.slice(0, 300) ?? null, this.#d.now());
  }
}
