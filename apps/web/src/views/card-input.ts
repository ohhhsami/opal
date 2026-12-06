// Typing a card in the wallet's form (plan/44-wallet.md): the number grouped as it is printed, the expiry with its
// slash, the code as long as the brand's, amounts as money, and the currencies by name.
import { cardBrand, luhn } from "@egg/schema";

export const digits = (s: string): string => s.replace(/\D/g, "");

/** How a brand's number is printed and how long its code is. */
export function shape(number: string): { groups: number[]; max: number; cvc: number } {
  return cardBrand(digits(number)) === "Amex" ? { groups: [4, 6, 5], max: 15, cvc: 4 } : { groups: [4, 4, 4, 4, 3], max: 19, cvc: 3 };
}

export function formatNumber(raw: string): string {
  const { groups, max } = shape(raw);
  let rest = digits(raw).slice(0, max);
  const out: string[] = [];
  for (const g of groups) { if (!rest) break; out.push(rest.slice(0, g)); rest = rest.slice(g); }
  return out.join(" ");
}

/** "4" is "04/", "12" is "12/"; deleting the slash deletes it. */
export function formatExpiry(raw: string, before: string): string {
  let d = digits(raw).slice(0, 4);
  if (d[0]! > "1") d = `0${d}`.slice(0, 4);
  const growing = raw.length > before.length;
  return d.length > 2 || (d.length === 2 && growing) ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
}

/** What is wrong with the number, once there is enough of it to say. */
export function numberError(raw: string, done: boolean): string | null {
  const d = digits(raw);
  const full = d.length >= (cardBrand(d) === "Amex" ? 15 : 16);
  if (!d || (!done && !full)) return null;
  return d.length < 12 || !luhn(d) ? "Check the number" : null;
}

export function expiryError(raw: string, done: boolean, now = new Date()): string | null {
  const d = digits(raw);
  if (!d || (!done && d.length < 4)) return null;
  const month = Number(d.slice(0, 2));
  if (d.length < 4 || month < 1 || month > 12) return "MM/YY";
  const year = 2000 + Number(d.slice(2, 4));
  return year * 12 + month < now.getFullYear() * 12 + now.getMonth() + 1 ? "Expired" : null;
}

/** Money as typed: a comma is a decimal point, at most two decimals. */
export function amount(raw: string): string {
  const [whole = "", ...rest] = raw.replace(/,/g, ".").replace(/[^\d.]/g, "").split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
}

const EURO = "AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK";
const BY_REGION: Record<string, string> = {
  ...Object.fromEntries(EURO.split(" ").map((r) => [r, "EUR"])),
  US: "USD", GB: "GBP", CH: "CHF", JP: "JPY", CA: "CAD", AU: "AUD", NZ: "NZD", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN",
  CZ: "CZK", HU: "HUF", IN: "INR", SG: "SGD", MY: "MYR", ID: "IDR", HK: "HKD", CN: "CNY", KR: "KRW", TW: "TWD", BR: "BRL",
  MX: "MXN", ZA: "ZAR", AE: "AED", SA: "SAR", TH: "THB", PH: "PHP", VN: "VND", TR: "TRY", IL: "ILS",
};

/** The currency of where this Mac says it is. */
export function localCurrency(): string {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region ?? "";
    return BY_REGION[region] ?? "USD";
  } catch {
    return "USD";
  }
}

/** Every currency by its name, the usual ones first. */
export function currencies(first: string[]): { code: string; name: string }[] {
  const names = new Intl.DisplayNames(undefined, { type: "currency" });
  const all = Intl.supportedValuesOf("currency");
  const top = [...new Set(first.filter((c) => all.includes(c)))];
  const name = (code: string) => `${code}  ${names.of(code) ?? ""}`.trim();
  return [...top, ...all.filter((c) => !top.includes(c))].map((code) => ({ code, name: name(code) }));
}

/** "€", "$", "CHF": what is shown after an amount. */
export function symbol(currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((p) => p.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
}
