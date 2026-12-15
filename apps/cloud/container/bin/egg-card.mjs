#!/usr/bin/env node
// Types the owner's card into the checkout open in the machine's browser (plan/44-wallet.md). The worker runs it
// after the owner said Once to a payment, and hands it the card on its input: never on the command line, in a file
// or in a log. It looks through every open page, newest first, and every frame in it, since a payment provider's
// fields are often in a frame of their own. It prints which fields it filled, never what it typed.
//   egg-card.mjs           types the card. Exit 0: number, expiry and code are in. 3: no box for the number, nothing
//                          typed. 4: some of it typed, the first error line says what is missing.
//   egg-card.mjs --check   types nothing and reads no card. Exit 0: a box for the number is there. 3: it is not.
//   egg-card.mjs --into <part>   the way that works on any page: types one part (number, expiry, month, year, cvc,
//                          name) into the box that was clicked into, whatever the page calls it. Exit 3: no box is
//                          clicked into, or it is plainly for something else. 4: the box did not take it.
//                          With --check it only looks.
// What went in is read back from the box each time. The last line on the output, "parts: ...", names the parts that
// took. It never presses a button: paying stays with whoever asked.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { WORDS, byWords, monthOnly } from "./egg-card-labels.mjs";

const CDP = process.env.EGG_CDP ?? "http://127.0.0.1:9222";

/** Each field, the ways a checkout's markup names it, the most telling first. The looser guesses come last. */
const FIELDS = {
  number: ['[autocomplete="cc-number"]', 'input[name="cardnumber"]', 'input[data-elements-stable-field-name="cardNumber"]', 'input[name*="card" i][name*="number" i]', 'input[id*="card" i][id*="number" i]', 'input[placeholder*="card number" i]', 'input[aria-label*="card number" i]', 'input[name$="cardno" i]', 'input[id$="cardno" i]', 'input[name$="card_no" i]', 'input[id$="card_no" i]', 'input[name$="card-no" i]', 'input[id$="card-no" i]', 'input[name*="cardnum" i]', 'input[id*="cardnum" i]', 'input[name*="card_num" i]', 'input[id*="card_num" i]', 'input[name*="ccnum" i]', 'input[id*="ccnum" i]', 'input[name*="cc_num" i]', 'input[name="pan" i]', 'input[id="pan" i]'],
  expiry: ['input[autocomplete="cc-exp"]', 'input[name="exp-date"]', 'input[data-elements-stable-field-name="cardExpiry"]', 'input[name*="expir" i]', 'input[id*="expir" i]', 'input[placeholder*="MM / YY" i]', 'input[placeholder*="MM/YY" i]', 'input[aria-label*="expir" i]', 'input[name*="expdate" i]', 'input[id*="expdate" i]', 'input[name*="exp_date" i]', 'input[id*="exp_date" i]', 'input[id*="exp-date" i]', 'input[name*="validthru" i]', 'input[id*="validthru" i]'],
  month: ['[autocomplete="cc-exp-month"]', 'select[name*="month" i]', 'select[id*="month" i]', 'input[name*="exp" i][name*="month" i]'],
  year: ['[autocomplete="cc-exp-year"]', 'select[name*="year" i]', 'select[id*="year" i]', 'input[name*="exp" i][name*="year" i]'],
  cvc: ['input[autocomplete="cc-csc"]', 'input[name="cvc"]', 'input[data-elements-stable-field-name="cardCvc"]', 'input[name*="cvc" i]', 'input[name*="cvv" i]', 'input[name*="csc" i]', 'input[id*="cvc" i]', 'input[id*="cvv" i]', 'input[placeholder*="CVC" i]', 'input[placeholder*="CVV" i]', 'input[aria-label*="security code" i]', 'input[name*="cvn" i]', 'input[id*="cvn" i]', 'input[name*="securitycode" i]', 'input[id*="securitycode" i]', 'input[name*="security_code" i]', 'input[id*="security_code" i]', 'input[name*="security-code" i]', 'input[id*="security-code" i]'],
  name: ['input[autocomplete="cc-name"]', 'input[name*="cardholder" i]', 'input[id*="cardholder" i]', 'input[name*="card" i][name*="name" i]', 'input[placeholder*="name on card" i]', 'input[aria-label*="name on card" i]', 'input[name*="holdername" i]', 'input[id*="holdername" i]', 'input[name*="holder_name" i]', 'input[id*="holder_name" i]', 'input[name*="nameoncard" i]', 'input[id*="nameoncard" i]', 'input[name*="name_on_card" i]', 'input[id*="name_on_card" i]'],
  postcode: ['input[autocomplete="postal-code"]', 'input[name="postal"]', 'input[name*="postal" i]', 'input[name*="zip" i]'],
};
const KINDS = Object.keys(FIELDS);
/** The parts that can be pointed at. */
const INTO = ["number", "expiry", "month", "year", "cvc", "name"];
const SAID = { number: "card number", expiry: "expiry", month: "expiry month", year: "expiry year", cvc: "security code", name: "name on card", postcode: "postcode" };

function playwright() {
  const roots = [process.env.EGG_PLAYWRIGHT, join(dirname(process.execPath), "..", "lib", "node_modules"), "/usr/local/lib/node_modules", "/usr/lib/node_modules"].filter(Boolean);
  for (const root of roots) {
    try { return createRequire(join(root, "_"))("playwright-core"); } catch { /* Try the next place. */ }
  }
  throw new Error("playwright-core is not installed on this machine");
}

/** The promise, or a refusal after `ms`: a frame that never answers must not hold the payment up. */
function within(ms, promise) {
  let timer;
  return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error("no answer")), ms); })]).finally(() => clearTimeout(timer));
}

async function input() {
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  const card = JSON.parse(text);
  if (!/^\d{12,19}$/.test(card.number ?? "") || !/^\d{2}$/.test(card.month ?? "") || !/^\d{4}$/.test(card.year ?? "") || (card.cvc !== "" && !/^\d{3,4}$/.test(card.cvc ?? ""))) throw new Error("the card that arrived is not whole");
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

/** Where each field is in the frame, by kind: by what its markup says first, then by the words a person reads beside it. */
async function find(frame) {
  if (!(await within(5000, frame.locator("input, select").count()).catch(() => 0))) return {};
  const at = Object.fromEntries(await Promise.all(KINDS.map(async (k) => [k, await visible(frame, FIELDS[k])])));
  const kinds = KINDS.filter((k) => !at[k] && WORDS[k]);
  if (!kinds.length) return at;
  try {
    const taken = await Promise.all(Object.values(at).filter(Boolean).map((el) => el.elementHandle({ timeout: 2000 })));
    const found = await within(5000, frame.evaluateHandle(byWords, { words: WORDS, kinds, taken }));
    for (const [k, handle] of await found.getProperties()) at[k] = handle.asElement();
  } catch { /* A frame that went away or does not answer has no more fields. */ }
  // One "Expiry" over two boxes: the box found for it is the month, and the year is the box after it.
  if (at.expiry) {
    try {
      const whose = (el) => (el.elementHandle ? el.elementHandle({ timeout: 2000 }) : el);
      const el = await whose(at.expiry);
      const taken = await Promise.all(["number", "cvc", "name", "postcode"].filter((k) => at[k]).map((k) => whose(at[k])));
      const parts = await (await within(5000, frame.evaluateHandle(monthOnly, { el, taken }))).getProperties();
      if (!(await parts.get("whole").jsonValue())) Object.assign(at, { expiry: null, month: el, year: parts.get("year").asElement() ?? at.year });
    } catch { /* It is typed as a whole expiry, and says so if the box does not take it. */ }
  }
  return at;
}

const digits = (s) => String(s ?? "").replace(/\D/g, "");
/** A field found by its words is a handle, which types under an older name. */
const keys = (el, text) => (el.pressSequentially ?? el.type).call(el, text, { delay: 25 });

/** Types into a field as a person would, so a provider's own script sees each key. Checked by the digits that landed. */
async function type(el, value, want = digits(value)) {
  try {
    await el.click({ timeout: 5000 });
    await el.fill("");
    await keys(el, value);
    if (digits(await el.inputValue().catch(() => "")) === want) return true;
    // A field that formats itself may take digits only.
    await el.fill("");
    await keys(el, want);
    return digits(await el.inputValue().catch(() => "")) === want;
  } catch {
    // A box that cannot be clicked or typed in did not take it. The reason may hold what was typed: it is not kept.
    return false;
  }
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

/** Types the card into the fields found in one frame, and nowhere else. Returns the kinds that took it. */
async function fill(at, card) {
  const filled = [];
  const yy = card.year.slice(-2);
  if (at.number && (await type(at.number, card.number))) filled.push("number");
  if (at.expiry) {
    if (await type(at.expiry, `${card.month}/${yy}`, `${card.month}${yy}`) || digits(await at.expiry.inputValue().catch(() => "")) === `${card.month}${card.year}`) filled.push("expiry");
  } else {
    if (at.month && ((await at.month.evaluate((e) => e.tagName)) === "SELECT" ? await choose(at.month, [card.month, String(Number(card.month))]) : await type(at.month, card.month))) filled.push("month");
    if (at.year && ((await at.year.evaluate((e) => e.tagName)) === "SELECT" ? await choose(at.year, [card.year, yy]) : await type(at.year, yy.length === 2 && (await at.year.getAttribute("maxlength")) === "4" ? card.year : yy))) filled.push("year");
  }
  if (card.cvc && at.cvc && (await type(at.cvc, card.cvc))) filled.push("cvc");
  // A name or postcode already there is the owner's or the shop's: it is left as it is.
  for (const k of ["name", "postcode"]) {
    const value = card[k];
    if (!at[k] || !value || (await at[k].inputValue().catch(() => "x"))) continue;
    await at[k].fill(value).then(() => filled.push(k), () => undefined);
  }
  return filled;
}

const NONE = "The card could not be typed: no card number box was found on the open pages. Nothing was typed and nothing was paid.";

/** The exit code and the one line for what was typed, given the kinds that had a box and the kinds that took it. */
function outcome(seen, filled) {
  const typed = KINDS.filter((k) => filled.has(k)).map((k) => SAID[k]);
  const expiry = filled.has("expiry") || (filled.has("month") && filled.has("year"));
  const parts = expiry ? [] : seen.has("expiry") || !(seen.has("month") || seen.has("year")) ? ["expiry"] : ["month", "year"];
  const need = ["number", ...parts, "cvc"].filter((k) => !filled.has(k));
  if (!need.length) return { code: 0, line: `Filled: ${typed.join(", ")}` };
  const absent = need.filter((k) => !seen.has(k)).map((k) => SAID[k]);
  const refused = need.filter((k) => seen.has(k)).map((k) => SAID[k]);
  const why = [refused.length ? `the ${refused.join(", ")} did not go in` : "", absent.length ? `found no box for: ${absent.join(", ")}` : ""].filter(Boolean).join(", and ");
  return { code: 4, line: `${typed.length ? `Typed the ${typed.join(", ")}, but` : "The card could not be typed:"} ${why}. Nothing was paid.` };
}

const host = (page) => { try { return new URL(page.url()).host || "an open page"; } catch { return "an open page"; } };

/** The box that was clicked into: the field with the caret, through frames and shadow roots, on the page in view first. */
async function clicked(pages) {
  const found = [];
  for (const page of pages) {
    let frame = page.mainFrame();
    for (let depth = 0; frame && depth < 8; depth++) {
      const active = await within(5000, frame.evaluateHandle(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a; })).catch(() => null);
      const el = active?.asElement() ?? null;
      const tag = el ? await el.evaluate((e) => e.tagName).catch(() => "") : "";
      if (tag === "IFRAME" || tag === "FRAME") { frame = await el.contentFrame().catch(() => null); continue; }
      if (tag === "INPUT" || tag === "SELECT") found.push({ page, frame, el, shown: await page.evaluate(() => document.visibilityState === "visible").catch(() => false) });
      break;
    }
  }
  return found.find((f) => f.shown) ?? found[0] ?? null;
}

/** Why the clicked box cannot take this part, or null. Only what is plain counts: a page may call its boxes anything. */
async function unfit(box, kind) {
  const is = await box.el.evaluate((e) => ({ list: e.tagName === "SELECT", type: e.type, auto: String(e.autocomplete ?? "").toLowerCase(), open: !e.disabled && !e.readOnly }));
  if (!is.open) return "the box that is clicked into cannot be typed in";
  if (is.list ? !["expiry", "month", "year"].includes(kind) : !["text", "tel", "number", "password"].includes(is.type)) return "the box that is clicked into is not one this can go in";
  if (/^(email|username|current-password|new-password|one-time-code|url|tel)/.test(is.auto)) return "the box that is clicked into is for something else";
  const { says, not } = await within(5000, box.frame.evaluate(byWords, { words: WORDS, kinds: [], taken: [], ask: box.el })).catch(() => ({}));
  if (not && !says) return "the box that is clicked into is for something else";
  const dated = (k) => ["expiry", "month", "year"].includes(k);
  return says && says !== kind && !(dated(says) && dated(kind)) ? `the box that is clicked into reads as the ${SAID[says]}, not the ${SAID[kind]}` : null;
}

/** Types one part of the card into the box that was clicked into. With no card, it only looks. */
async function point(pages, kind, card) {
  const how = `Click into the box for the ${SAID[kind]}, then run the same command again.`;
  const box = await clicked(pages);
  if (!box) return { code: 3, line: `No box is clicked into on the open pages. ${how} Nothing was typed.` };
  const wrong = await unfit(box, kind);
  if (wrong) return { code: 3, line: `Nothing was typed: ${wrong}. ${how}` };
  if (!card) return { code: 0, line: `A box is clicked into on the open page at ${host(box.page)}.` };
  if (kind === "name") {
    if (!card.name) return { code: 3, line: "Nothing was typed: no name is kept with this card." };
    const took = await box.el.fill(card.name).then(async () => (await box.el.inputValue()) === card.name, () => false);
    return took ? { code: 0, line: "Typed the name on card into the box that is clicked into.", parts: ["name"] } : { code: 4, line: "The name on card did not go into the box that is clicked into." };
  }
  // A list, or a box with room for two characters, takes the month of an expiry and no more.
  const whole = kind !== "expiry" || await within(5000, box.frame.evaluateHandle(monthOnly, { el: box.el, taken: [] })).then(async (m) => (await m.getProperties()).get("whole").jsonValue(), () => true);
  const part = whole ? kind : "month";
  const took = (await fill({ [part]: box.el }, card)).includes(part);
  return took ? { code: 0, line: `Typed the ${SAID[part]} into the box that is clicked into.`, parts: [part] } : { code: 4, line: `The ${SAID[part]} did not go into the box that is clicked into. Nothing was paid.` };
}

async function main() {
  const check = process.argv.includes("--check");
  const into = process.argv.includes("--into") ? process.argv[process.argv.indexOf("--into") + 1] ?? "" : null;
  if (into !== null && !INTO.includes(into)) throw new Error(`usage: egg-card.mjs [--check] [--into ${INTO.join("|")}]`);
  const card = check ? null : await input();
  const browser = await playwright().chromium.connectOverCDP(CDP, { timeout: 15_000 });
  try {
    // Every window's pages, the newest first.
    const pages = browser.contexts().flatMap((context) => context.pages()).reverse();
    if (!pages.length) throw new Error("the browser has no window");
    if (into) {
      const done = await point(pages, into, card);
      if (done.code) console.error(done.line);
      else console.log(done.line);
      if (card) console.log(`parts: ${(done.parts ?? []).join(" ")}`);
      process.exitCode = done.code;
      return;
    }
    // The checkout is the newest page with a box for the card number.
    for (const page of pages) {
      const frames = [];
      for (const frame of page.frames()) frames.push(await find(frame));
      const forms = frames.filter((at) => at.number);
      if (!forms.length) continue;
      if (check) return console.log(`A card number box is on the open page at ${host(page)}.`);
      const seen = new Set(), filled = new Set();
      const note = (at, done) => {
        for (const k of KINDS) if (at[k]) seen.add(k);
        for (const k of done) filled.add(k);
      };
      for (const at of forms) note(at, await fill(at, card));
      // Its other frames may hold the expiry and code apart. They get only what is still missing.
      for (const at of filled.has("number") ? frames.filter((at) => !at.number) : []) {
        const dated = filled.has("expiry") || (filled.has("month") && filled.has("year"));
        const still = SPLIT.filter((k) => !filled.has(k) && (k === "cvc" || !dated));
        const rest = Object.fromEntries(still.filter((k) => at[k]).map((k) => [k, at[k]]));
        note(rest, await fill(rest, card));
      }
      const { code, line } = outcome(seen, filled);
      if (code) console.error(line);
      else console.log(line);
      console.log(`parts: ${INTO.filter((k) => filled.has(k)).join(" ")}`);
      process.exitCode = code;
      return;
    }
    console.error(NONE);
    process.exitCode = 3;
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
