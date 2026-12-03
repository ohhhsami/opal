// The wallet (plan/44-wallet.md): a prepaid card the owner tops up, sealed in the worker, and the payments made with it.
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

/** What the owner types once. Numbers in the currency's main unit. */
export const WalletPut = z.strictObject({
  number: z.string().max(40), expiry: z.string().max(10), cvc: z.string().max(6), name: z.string().max(80),
  postcode: z.string().max(16).default(""), currency: z.string().max(3), perPurchase: z.number().positive().max(1_000_000), perMonth: z.number().positive().max(1_000_000),
});
export type WalletPut = z.infer<typeof WalletPut>;

/** The card as it is sealed: tidied. */
export type WalletCard = { number: string; month: string; year: string; cvc: string; name: string; postcode: string };

/** Tidies what was typed. Returns what is wrong, in the owner's words, or the card and its limits. */
export function walletCardOf(input: WalletPut, now: Date): { error: string } | { card: WalletCard; currency: string; perPurchase: number; perMonth: number } {
  const number = input.number.replace(/[\s-]/g, "");
  if (!luhn(number)) return { error: "Card number does not look right" };
  const exp = /^\s*(\d{1,2})\s*\/\s*(\d{2}|\d{4})\s*$/.exec(input.expiry);
  const month = exp ? Number(exp[1]) : 0;
  if (!exp || month < 1 || month > 12) return { error: "Expiry is MM/YY" };
  const year = exp[2]!.length === 2 ? 2000 + Number(exp[2]) : Number(exp[2]);
  if (year * 12 + month < now.getUTCFullYear() * 12 + now.getUTCMonth() + 1) return { error: "The card has expired" };
  const cvc = input.cvc.trim();
  if (!/^\d{3,4}$/.test(cvc)) return { error: "Security code is 3 or 4 digits" };
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) return { error: "Name on card is missing" };
  const currency = input.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return { error: "Currency is three letters, like EUR" };
  if (input.perPurchase > input.perMonth) return { error: "One purchase cannot be more than a month" };
  return {
    card: { number, month: String(month).padStart(2, "0"), year: String(year), cvc, name, postcode: input.postcode.trim().slice(0, 16) },
    currency, perPurchase: round(input.perPurchase), perMonth: round(input.perMonth),
  };
}

export const round = (n: number): number => Math.round(n * 100) / 100;

/** What may be shown of the card. Never the number past its last four, never the code. */
export type WalletShown = { brand: string; last4: string; expiry: string; currency: string; perPurchase: number; perMonth: number };
export const PAYMENT_STATES = ["asked", "filled", "denied", "expired", "failed"] as const;
export type PaymentState = (typeof PAYMENT_STATES)[number];
/** One payment a hatchling asked for. `filled` is when the card was typed in: it counts toward the month from then. */
export type Payment = { id: string; at: string; hatchling: string; by: string | null; shop: string; what: string; amount: number; currency: string; state: PaymentState; note: string | null };
export type WalletState = { card: WalletShown | null; spent: number; payments: Payment[] };
/** A hatchling asks to pay. */
export type PaymentAsk = { hatchling: string; by: string | null; approval: string; shop: string; what: string; amount: number; currency: string };

/** The action on the approval card. Cards whose action starts so are answered once or not at all. */
export const payAction = (amount: number, currency: string, shop: string): string => `Pay ${amount.toFixed(2)} ${currency} at ${shop}`.slice(0, 80);
export const ONCE_ONLY = /^Pay /;
