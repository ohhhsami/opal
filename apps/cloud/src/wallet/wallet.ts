// The wallet, for the Hub (plan/44-wallet.md). It keeps the cards sealed, picks the one a payment is for, checks it
// against that card's limits, and opens it only to type it into a checkout the owner said Once to. Its object
// decides whether a run may ask.
import { cardBrand, cardLabel, limitsOf, round, shortId, WALLET_MAX, walletCardOf, type Payment, type PaymentAsk, type PaymentState, type WalletCard, type WalletEdit, type WalletPut, type WalletShown, type WalletState } from "@egg/schema";
import type { Sql } from "../store/sql.ts";
import type { Sealed } from "../vault-crypto.ts";
import { addCard, addPayment, cardsOf, dropCard, getCard, type Kept, listPayments, migrateWallet, paymentFor, putBackPayment, setPayment, setShown, spentWith } from "./store.ts";

export type WalletDeps = {
  sql: Sql;
  seal(name: string, value: string): Promise<Sealed>;
  open(name: string, sealed: Sealed): Promise<string | null>;
  now(): Date;
};

const NONE = "There is no card. The owner adds one in Settings, Wallet.";
/** How long the rest of a card typed in part may go on being typed, from its first part. */
export const FILL_MS = 30 * 60_000;

/** A card as a run is told of it: what to name it by, what it pays in, and what the owner keeps it for. */
export const cardLine = (c: { brand: string; last4: string; currency: string; perPurchase: number; note: string }): string =>
  `${cardLabel(c)}: ${c.currency}, up to ${c.perPurchase.toFixed(2)} a purchase${c.note ? `. For: ${c.note}` : ""}`;

export class Wallet {
  readonly #d: WalletDeps;
  constructor(deps: WalletDeps) {
    this.#d = deps;
    migrateWallet(deps.sql);
  }

  #spent = (c: Kept): WalletShown => ({ ...c, spent: spentWith(this.#d.sql, c.id, this.#d.now()) });

  cards(): WalletShown[] { return cardsOf(this.#d.sql).map(this.#spent); }

  state(): WalletState { return { cards: this.cards(), payments: listPayments(this.#d.sql) }; }

  async put(input: WalletPut, codeAtCheckout = false): Promise<WalletState | { error: string }> {
    const made = walletCardOf(input, this.#d.now(), codeAtCheckout);
    if ("error" in made) return made;
    const kept = cardsOf(this.#d.sql);
    if (kept.length >= WALLET_MAX) return { error: `${WALLET_MAX} cards is the most` };
    const last4 = made.card.number.slice(-4);
    if (kept.some((c) => c.last4 === last4)) return { error: `A card ending ${last4} is there already. Change it, or remove it first` };
    const id = `card_${shortId()}`;
    const shown: Kept = {
      id, brand: cardBrand(made.card.number), last4, expiry: `${made.card.month}/${made.card.year.slice(-2)}`,
      note: made.note, currency: made.currency, perPurchase: made.perPurchase, perMonth: made.perMonth,
    };
    const seal = `wallet:card:${id}`;
    addCard(this.#d.sql, shown, seal, await this.#d.seal(seal, JSON.stringify(made.card)), this.#d.now());
    return this.state();
  }

  edit(id: string, input: WalletEdit): WalletState | { error: string } {
    const row = getCard(this.#d.sql, id);
    if (!row) return { error: "No such card" };
    const limited = limitsOf(input);
    if ("error" in limited) return limited;
    setShown(this.#d.sql, { ...row.shown, ...limited });
    return this.state();
  }

  remove(id: string): WalletState {
    dropCard(this.#d.sql, id);
    return this.state();
  }

  /**
   * The card a payment is for, and whether it fits that card, in a run's words. `named`: its last four, or its
   * label. With one card, naming it is not needed; with several, it is.
   */
  choose(amount: number, currency: string, named: string): { id: string; label: string } | { error: string } {
    const cards = cardsOf(this.#d.sql);
    if (!cards.length) return { error: NONE };
    const list = cards.map((c) => `  ${cardLine(c)}`).join("\n");
    const want = named.trim().toLowerCase();
    const card = want ? cards.find((c) => c.last4 === want.slice(-4) && (want.length === 4 || cardLabel(c).toLowerCase() === want || c.id === want)) : cards.length === 1 ? cards[0] : undefined;
    if (!card) return { error: want ? `No card ${named}. The cards:\n${list}` : `Several cards. Name one with --card <last four>, by what each is for:\n${list}` };
    const wrong = this.#fits(card, amount, currency);
    return wrong ? { error: wrong } : { id: card.id, label: cardLabel(card) };
  }

  #fits(card: Kept, amount: number, currency: string): string | null {
    const label = cardLabel(card);
    if (currency !== card.currency) return `${label} pays in ${card.currency}. Choose ${card.currency} at the checkout, use another card, or tell the owner.`;
    if (amount > card.perPurchase) return `Over the most for one purchase with ${label}, ${card.perPurchase.toFixed(2)} ${card.currency}. Tell the owner.`;
    const left = round(card.perMonth - spentWith(this.#d.sql, card.id, this.#d.now()));
    if (amount > left) return `Over what is left this month on ${label}, ${Math.max(0, left).toFixed(2)} ${card.currency}. Tell the owner.`;
    return null;
  }

  ask(ask: PaymentAsk): Payment {
    const card = getCard(this.#d.sql, ask.card);
    addPayment(this.#d.sql, `pay_${shortId()}`, ask, card ? cardLabel(card.shown) : "", this.#d.now());
    return this.find(ask.hatchling, ask.approval)!;
  }

  find(hatchling: string, approval: string): Payment | null {
    const found = paymentFor(this.#d.sql, hatchling, approval);
    if (!found) return null;
    const { cardId: _, filledAt: __, ...payment } = found;
    return payment;
  }

  /**
   * The card, for the one fill the owner said Once to. The payment counts toward its card's month from here, so the
   * limits are checked again. Only once per payment, but for `more`: the rest of a card typed in part, box by box,
   * which is the same fill going on.
   */
  async open(hatchling: string, approval: string, more = false): Promise<{ card: WalletCard; payment: Payment } | { error: string }> {
    const found = paymentFor(this.#d.sql, hatchling, approval);
    if (!found) return { error: "No such payment" };
    const { cardId, filledAt, ...payment } = found;
    const going = more && payment.state === "filled" && filledAt !== null && this.#d.now().getTime() - Date.parse(filledAt) < FILL_MS;
    if (payment.state !== "asked" && !going) return { error: `This payment is ${payment.state} already` };
    const row = cardId ? getCard(this.#d.sql, cardId) : null;
    // A fill going on was checked when it began, and is in the month already.
    const wrong = !row ? "That card was removed. Ask again with another." : going ? null : this.#fits(row.shown, payment.amount, payment.currency);
    if (wrong) {
      setPayment(this.#d.sql, payment.id, "failed", wrong, this.#d.now());
      return { error: wrong };
    }
    const text = await this.#d.open(row!.seal, row!.sealed);
    if (!text) return { error: NONE };
    if (!going && !setPayment(this.#d.sql, payment.id, "filled", null, this.#d.now())) return { error: "This payment moved on already" };
    return { card: JSON.parse(text) as WalletCard, payment: { ...payment, state: "filled" } };
  }

  /** The fill typed nothing: the payment waits for another try with the same yes. */
  putBack(hatchling: string, approval: string): void {
    const payment = paymentFor(this.#d.sql, hatchling, approval);
    if (payment) putBackPayment(this.#d.sql, payment.id);
  }

  settle(hatchling: string, approval: string, state: PaymentState, note: string | null): void {
    const payment = paymentFor(this.#d.sql, hatchling, approval);
    if (payment) setPayment(this.#d.sql, payment.id, state, note?.slice(0, 300) ?? null, this.#d.now());
  }
}
