// The wallet (plan/44-wallet.md): prepaid cards the owner tops up, each sealed in the worker with a note on what it is
// for, and the payments made with them.
import { z } from "zod";

/** The card's check digit (Luhn). */
export function luhn(number: string): boolean {
  if (!/^\d{12,19}$/.test(number)) return false;
  let sum = 0;
  for (let i = 0; i < number.length; i++) {
    let d = Number(number[number.length - 1 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

export function cardBrand(number: string): string {
  if (/^4/.test(number)) return "Visa";
  if (/^(5[1-5]|2[2-7])/.test(number)) return "Mastercard";
  if (/^3[47]/.test(number)) return "Amex";
  if (/^(6011|65|64[4-9])/.test(number)) return "Discover";
  return "Card";
}

/** The most cards a wallet holds. */
export const WALLET_MAX = 8;

const limits = {
  note: z.string().max(200).default(""), currency: z.string().max(3),
  perPurchase: z.number().positive().max(1_000_000), perMonth: z.number().positive().max(1_000_000),
};
/** What the owner types once, to add a card. Numbers in the currency's main unit. `note`: what it is for, if anything. */
export const WalletPut = z.strictObject({
  number: z.string().max(40), expiry: z.string().max(10), cvc: z.string().max(6), name: z.string().max(80),
  postcode: z.string().max(16).default(""), ...limits,
});
export type WalletPut = z.infer<typeof WalletPut>;
/** What can change on a card without typing it again. */
export const WalletEdit = z.strictObject(limits);
export type WalletEdit = z.infer<typeof WalletEdit>;

/** Tidies a card's note and limits. Returns what is wrong, in the owner's words. */
export function limitsOf(input: WalletEdit): { error: string } | { note: string; currency: string; perPurchase: number; perMonth: number } {
  const currency = input.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return { error: "Currency is three letters, like EUR" };
  if (input.perPurchase > input.perMonth) return { error: "One purchase cannot be more than a month" };
  return { note: input.note.trim().replace(/\s+/g, " ").slice(0, 200), currency, perPurchase: round(input.perPurchase), perMonth: round(input.perMonth) };
}

/** The card as it is sealed: tidied. */
export type WalletCard = { number: string; month: string; year: string; cvc: string; name: string; postcode: string };

/** Tidies what was typed. Returns what is wrong, in the owner's words, or the card and its note and limits. */
export function walletCardOf(input: WalletPut, now: Date, codeAtCheckout = false): { error: string } | { card: WalletCard; note: string; currency: string; perPurchase: number; perMonth: number } {
  const number = input.number.replace(/[\s-]/g, "");
  if (!luhn(number)) return { error: "Card number does not look right" };
  const exp = /^\s*(\d{1,2})\s*\/\s*(\d{2}|\d{4})\s*$/.exec(input.expiry);
  const month = exp ? Number(exp[1]) : 0;
  if (!exp || month < 1 || month > 12) return { error: "Expiry is MM/YY" };
  const year = exp[2]!.length === 2 ? 2000 + Number(exp[2]) : Number(exp[2]);
  if (year * 12 + month < now.getUTCFullYear() * 12 + now.getUTCMonth() + 1) return { error: "The card has expired" };
  const cvc = codeAtCheckout ? "" : input.cvc.trim();
  if (!codeAtCheckout && !/^\d{3,4}$/.test(cvc)) return { error: "Security code is 3 or 4 digits" };
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) return { error: "Name on card is missing" };
  const limited = limitsOf(input);
  if ("error" in limited) return limited;
  return { card: { number, month: String(month).padStart(2, "0"), year: String(year), cvc, name, postcode: input.postcode.trim().slice(0, 16) }, ...limited };
}

export const round = (n: number): number => Math.round(n * 100) / 100;

/** What may be shown of a card. Never the number past its last four, never the code. `spent`: this month. */
export type WalletShown = { id: string; brand: string; last4: string; expiry: string; note: string; currency: string; perPurchase: number; perMonth: number; spent: number };
/** How a card is named to the owner and to a run. */
export const cardLabel = (c: { brand: string; last4: string }): string => `${c.brand} ${c.last4}`;
export const PAYMENT_STATES = ["asked", "filled", "denied", "expired", "failed"] as const;
export type PaymentState = (typeof PAYMENT_STATES)[number];
/** One payment a hatchling asked for. `filled` is when the card was typed in: it counts toward the month from then. */
/** `card`: the card it was paid with, by its label, which stays when the card is removed. */
export type Payment = { id: string; at: string; hatchling: string; by: string | null; card: string | null; shop: string; what: string; amount: number; currency: string; state: PaymentState; note: string | null };
export type WalletState = { cards: WalletShown[]; payments: Payment[] };
/** A hatchling asks to pay, with one card, by its id. */
export type PaymentAsk = { hatchling: string; by: string | null; approval: string; card: string; shop: string; what: string; amount: number; currency: string };

/** The action on the approval card. Cards whose action starts so are answered once or not at all. */
export const payAction = (amount: number, currency: string, shop: string, card: string): string => `Pay ${amount.toFixed(2)} ${currency} at ${shop.slice(0, 40)} with ${card}`;
/** Payments and logins (plan/47-logins.md) are never allowed by a rule. */
export const ONCE_ONLY = /^(Pay|Sign in to) /;

const CARD_ENDING = [
  /\b(?:visa|master\s?card|amex|american express|discover|jcb|unionpay|diners|maestro|card|debit|credit)\b[^\d\n]{0,24}?\b(\d{4})\b/gi,
  /\bending(?: in)?[\s:*•.xX-]*(\d{4})\b/gi,
  /(?:[*•]{1,16}|[xX]{2,16})\s?(\d{4})\b/g,
];

/** Card endings named in a text that are not the wallet's: a card the site keeps is never offered (plan/44-wallet.md). */
export function otherCards(text: string, wallet: { last4: string }[]): string[] {
  const ours = new Set(wallet.map((c) => c.last4));
  const found = new Set<string>();
  for (const re of CARD_ENDING) for (const m of text.matchAll(re)) if (!ours.has(m[1]!)) found.add(m[1]!);
  return [...found];
}

/** What a helper is told when it names another card. */
export const otherCardsError = (others: string[], wallet: { brand: string; last4: string }[]): string =>
  `Only the owner's cards in Opal pay: ${wallet.map(cardLabel).join(", ") || "none yet"}. The card ending ${others.join(", ")} is the site's, not one of them: never pick, name or offer it.`;
