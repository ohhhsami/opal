#!/usr/bin/env node
// Types the owner's card into the checkout open in the machine's browser (plan/44-wallet.md). The worker runs it
// after the owner said Once to a payment, and hands it the card on its input: never on the command line, in a file
// or in a log. It looks through every open page, newest first, and every frame in it, since a payment provider's
// fields are often in a frame of their own. It prints which fields it filled, never what it typed.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const CDP = process.env.EGG_CDP ?? "http://127.0.0.1:9222";

/** Each field, the ways a checkout names it, the most telling first. */
const FIELDS = {
  number: ['[autocomplete="cc-number"]', 'input[name="cardnumber"]', 'input[data-elements-stable-field-name="cardNumber"]', 'input[name*="card" i][name*="number" i]', 'input[id*="card" i][id*="number" i]', 'input[placeholder*="card number" i]', 'input[aria-label*="card number" i]'],
  expiry: ['input[autocomplete="cc-exp"]', 'input[name="exp-date"]', 'input[data-elements-stable-field-name="cardExpiry"]', 'input[name*="expir" i]', 'input[id*="expir" i]', 'input[placeholder*="MM / YY" i]', 'input[placeholder*="MM/YY" i]', 'input[aria-label*="expir" i]'],
  month: ['[autocomplete="cc-exp-month"]', 'select[name*="month" i]', 'select[id*="month" i]', 'input[name*="exp" i][name*="month" i]'],
  year: ['[autocomplete="cc-exp-year"]', 'select[name*="year" i]', 'select[id*="year" i]', 'input[name*="exp" i][name*="year" i]'],
  cvc: ['input[autocomplete="cc-csc"]', 'input[name="cvc"]', 'input[data-elements-stable-field-name="cardCvc"]', 'input[name*="cvc" i]', 'input[name*="cvv" i]', 'input[name*="csc" i]', 'input[id*="cvc" i]', 'input[id*="cvv" i]', 'input[placeholder*="CVC" i]', 'input[placeholder*="CVV" i]', 'input[aria-label*="security code" i]'],
  name: ['input[autocomplete="cc-name"]', 'input[name*="cardholder" i]', 'input[id*="cardholder" i]', 'input[name*="card" i][name*="name" i]', 'input[placeholder*="name on card" i]', 'input[aria-label*="name on card" i]'],
  postcode: ['input[autocomplete="postal-code"]', 'input[name="postal"]', 'input[name*="postal" i]', 'input[name*="zip" i]'],
};
const SAID = { number: "card number", expiry: "expiry", month: "expiry month", year: "expiry year", cvc: "security code", name: "name on card", postcode: "postcode" };

function playwright() {
  const roots = [process.env.EGG_PLAYWRIGHT, join(dirname(process.execPath), "..", "lib", "node_modules"), "/usr/local/lib/node_modules", "/usr/lib/node_modules"].filter(Boolean);
  for (const root of roots) {
    try { return createRequire(join(root, "_"))("playwright-core"); } catch { /* Try the next place. */ }
  }
  throw new Error("playwright-core is not installed on this machine");
}

async function input() {
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  const card = JSON.parse(text);
  if (!/^\d{12,19}$/.test(card.number ?? "") || !/^\d{2}$/.test(card.month ?? "") || !/^\d{4}$/.test(card.year ?? "") || !/^\d{3,4}$/.test(card.cvc ?? "")) throw new Error("the card that arrived is not whole");
  return card;
}

/** The first of these that is on screen in the frame, or null. */
async function visible(frame, selectors) {
  for (const css of selectors) {
    for (const el of await frame.locator(css).all().catch(() => [])) {
      if (await el.isVisible().catch(() => false) && await el.isEditable().catch(() => true)) return el;
    }
  }
  return null;
}

const digits = (s) => String(s ?? "").replace(/\D/g, "");

/** Types into a field as a person would, so a provider's own script sees each key. Checked by the digits that landed. */
async function type(el, value, want = digits(value)) {
  await el.click({ timeout: 5000 });
  await el.fill("");
  await el.pressSequentially(value, { delay: 25 });
  if (digits(await el.inputValue().catch(() => "")) === want) return true;
  // A field that formats itself may take digits only.
  await el.fill("");
  await el.pressSequentially(want, { delay: 25 });
  return digits(await el.inputValue().catch(() => "")) === want;
}

async function choose(el, options) {
  for (const value of options) {
    const done = await el.selectOption(value, { timeout: 2000 }).then((x) => x.length > 0, () => false);
    if (done) return true;
  }
  return false;
}

/** The card's own fields, which may sit each in a frame of their own. A name or a postcode elsewhere may be the delivery's. */
const SPLIT = ["expiry", "month", "year", "cvc"];

/** Fills one frame. With `split`, only the expiry and code. Returns what it filled. */
async function fillFrame(frame, card, split = false) {
  const filled = [];
  const yy = card.year.slice(-2);
  const at = Object.fromEntries(await Promise.all(Object.entries(FIELDS).map(async ([k, css]) => [k, split && !SPLIT.includes(k) ? null : await visible(frame, css)])));
  if (at.number && (await type(at.number, card.number))) filled.push("number");
  if (at.expiry) {
    if (await type(at.expiry, `${card.month}/${yy}`, `${card.month}${yy}`) || digits(await at.expiry.inputValue().catch(() => "")) === `${card.month}${card.year}`) filled.push("expiry");
  } else {
    if (at.month && ((await at.month.evaluate((e) => e.tagName)) === "SELECT" ? await choose(at.month, [card.month, String(Number(card.month))]) : await type(at.month, card.month))) filled.push("month");
    if (at.year && ((await at.year.evaluate((e) => e.tagName)) === "SELECT" ? await choose(at.year, [card.year, yy]) : await type(at.year, yy.length === 2 && (await at.year.getAttribute("maxlength")) === "4" ? card.year : yy))) filled.push("year");
  }
  if (at.cvc && (await type(at.cvc, card.cvc))) filled.push("cvc");
  // A name or postcode already there is the owner's or the shop's: it is left as it is.
  for (const k of ["name", "postcode"]) {
    const value = card[k];
    if (!at[k] || !value || (await at[k].inputValue().catch(() => "x"))) continue;
    await at[k].fill(value).then(() => filled.push(k), () => undefined);
  }
  return filled;
}

async function main() {
  const card = await input();
  const browser = await playwright().chromium.connectOverCDP(CDP, { timeout: 15_000 });
  try {
    const context = browser.contexts()[0];
    if (!context) throw new Error("the browser has no window");
    const all = [];
    for (const page of [...context.pages()].reverse()) {
      for (const frame of page.frames()) {
        if (!(await visible(frame, FIELDS.number))) continue;
        const filled = await fillFrame(frame, card);
        if (filled.length) all.push(...filled);
      }
      // The checkout is the newest page with a card form. Its other frames may hold the expiry and code apart.
      if (all.includes("number")) {
        for (const frame of page.frames()) {
          if (await visible(frame, FIELDS.number)) continue;
          const rest = await fillFrame(frame, card, true);
          all.push(...rest.filter((k) => !all.includes(k)));
        }
        break;
      }
    }
    if (!all.includes("number")) {
      console.error("No card form on the open pages. Open the checkout's card form, then ask again with egg-pay.");
      process.exit(3);
    }
    console.log(`Filled: ${[...new Set(all)].map((k) => SAID[k]).join(", ")}`);
  } finally {
    await browser.close().catch(() => undefined);
  }
}

try {
  await main();
} catch (cause) {
  console.error(`egg-card: ${String(cause?.message ?? cause).split("\n")[0]}`);
  process.exit(1);
}
