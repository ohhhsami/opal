// A run paying at a shop (plan/44-wallet.md). The first call asks the owner, with the amount and the shop. The
// second, after Once, has the worker type the card into the checkout open in the machine's browser. The run never
// holds the card: it goes from the Hub to a program in the machine on its input.
// The card goes in by what the checkout's markup says, then by the words a person reads beside each box, and where
// neither finds a box, into the box the run has clicked (--into): that works on any page a person could type in.
// What is typed is read back, and the worker keeps which parts are in, so one yes carries the card through all of it.
import { levelOf, payAction, round, type Approval } from "@egg/schema";
import type { Core } from "./core.ts";
import { errorText } from "./http.ts";
import type { Ask } from "./inside-apps.ts";
import { BIN } from "./machine/env.ts";
import { getApproval, lastYes, spend, standingYes, unspend } from "./store/approvals.ts";
import { activeRun } from "./store/runs.ts";
import { getMeta, setMeta } from "./store/sql.ts";

export type PayAsk = { amount?: unknown; currency?: unknown; shop?: unknown; what?: unknown; card?: unknown; into?: unknown; approval?: unknown };
export type PayAnswer = { ok: true; filled: string; whole: boolean } | { ok: false; error: string } | { ok: false; ask: Approval };
/** One yes at work: the parts of the card that are in the page, the tries in a row that added nothing, and every try. */
type Fill = { codeAtCheckout?: boolean; parts: string[]; tries: number; calls: number };

const USAGE = `usage: egg-pay <amount> <currency> "<shop>" "<what>" [--card <last four>] [--into number|expiry|month|year|code|name]`;
const text = (x: unknown, max: number): string => (typeof x === "string" ? x.trim().replace(/\s+/g, " ").slice(0, max) : "");
/** The program says so when it typed nothing: no box for a card number, or no box clicked into. */
const NOTHING_TYPED = 3;
/** And so when some of what it was to type did not go in. */
const IN_PART = 4;
/** How often in a row one yes is tried with nothing more going in, and how often it is tried in all. */
export const PAY_TRIES = 3;
export const PAY_CALLS = 12;
/** What --into names, as the program knows it. */
const INTO: Record<string, string> = { number: "number", expiry: "expiry", month: "month", year: "year", code: "cvc", name: "name" };
const NO_BOX = "I could not find where to type the card on this page.";
const OPEN_FORM = "Open the form where the card number goes (choose to pay with a new card), then run the same egg-pay command again. If the form is open and it still finds no box, click into the card number box yourself and run the same command with --into number, then the same for --into expiry and --into code.";
const GOING = "pay.going";
const fillKey = (id: string): string => `pay.fill.${id}`;
const firstLine = (s: string): string => s.trim().split("\n")[0]?.slice(0, 200) ?? "";

/** What a card still needs to be whole: the number, the expiry as one or as month and year, and the code. */
function left(p: string[], codeAtCheckout = false): { said: string; flag: string }[] {
  const dated = p.includes("expiry") || (p.includes("month") && p.includes("year"));
  return [
    p.includes("number") ? null : { said: "card number", flag: "number" },
    dated ? null : p.includes("month") ? { said: "expiry year", flag: "year" } : p.includes("year") ? { said: "expiry month", flag: "month" } : { said: "expiry", flag: "expiry" },
    codeAtCheckout || p.includes("cvc") ? null : { said: "security code", flag: "code" },
  ].filter((x) => x !== null);
}
/** With the number and the expiry in the page a card can pay where no code is asked: from then on the payment counts. */
const usable = (p: string[]): boolean => left(p).every((r) => r.flag === "code");
const spentUp = (f: Fill): boolean => f.tries >= PAY_TRIES || f.calls >= PAY_CALLS;
const NO_CODE = "If the page has no box for a security code, the card is in as far as it asks: check the total, then place the order.";
const pointAt = (rest: { said: string; flag: string }[]): string =>
  `Still to type: ${rest.map((r) => r.said).join(", ")}. For each, click into its box on the page, then run the same egg-pay command with ${rest.map((r) => `--into ${r.flag}`).join(", then ")}.${rest.every((r) => r.flag === "code") ? ` ${NO_CODE}` : ""}`;

function track(core: Core, id: string, on: boolean): void {
  const list = (getMeta<string[]>(core.sql, GOING) ?? []).filter((x) => x !== id);
  setMeta(core.sql, GOING, on ? [...list, id] : list);
}

/** A card with no number or no expiry in the page when its run ends was not paid with: the payment fails and leaves the month. */
export async function closePays(core: Core): Promise<void> {
  const list = getMeta<string[]>(core.sql, GOING) ?? [];
  if (!list.length) return;
  const hub = core.hub();
  for (const id of list) await hub.paymentSettle(core.id, id, "failed", "The card was typed only in part");
  setMeta(core.sql, GOING, []);
}

export async function payCall(core: Core, ask: Ask, body: PayAsk): Promise<PayAnswer> {
  const run = activeRun(core.sql);
  if (!run || run.status !== "running") return { ok: false, error: "No run is going. Paying belongs to a run." };
  const hub = core.hub();
  const { hatchling } = core.identity();
  const allowed = () => levelOf(core.identity().hatchling, "pay") !== "never" && activeRun(core.sql)?.id === run.id;
  const blocked = { ok: false, error: "This helper cannot pay in this run. Check its access in Helpers." } as const;
  if (!allowed()) return blocked;
  const flag = text(body.into, 10);
  const into = flag ? INTO[flag] : null;
  if (into === undefined) return { ok: false, error: USAGE };
  const program = ["node", `${BIN}/egg-card.mjs`, ...(into ? ["--into", into] : [])];
  try {
    const id = text(body.approval, 40);
    if (!id) {
      const amount = typeof body.amount === "number" ? round(body.amount) : Number.NaN;
      const currency = text(body.currency, 3).toUpperCase(), shop = text(body.shop, 60), what = text(body.what, 300);
      if (!(amount > 0) || !/^[A-Z]{3}$/.test(currency) || !shop) return { ok: false, error: USAGE };
      const chosen = await hub.walletCheck(amount, currency, text(body.card, 40));
      if ("error" in chosen) return { ok: false, error: chosen.error };
      const action = payAction(amount, currency, shop, chosen.label);
      // A yes whose card is not all in yet still holds for the same payment in this run: the owner is not asked twice.
      const held = standingYes(core.sql, run.id, action) ?? lastYes(core.sql, run.id, action);
      const prior = held ? await hub.payment(core.id, held) : null;
      const state = prior && prior.shop === shop && prior.what === what && prior.currency === currency &&
        prior.amount === amount && prior.card === chosen.label ? prior.state : null;
      const fill = held ? getMeta<Fill>(core.sql, fillKey(held)) : null;
      const wanted = fill ? (into === "name" ? !fill.parts.includes("name") : left(fill.parts, fill.codeAtCheckout).length > 0) : false;
      if (held && (state === "asked" || (state === "filled" && fill && fill.parts.length > 0 && wanted && !spentUp(fill)))) return await payCall(core, ask, { approval: held, into: flag });
      // The owner is asked only when the card can be typed: a yes to a page with no box for it would be wasted.
      const seen = await core.machine.run([...program, "--check"]);
      if (seen.code === NOTHING_TYPED) return { ok: false, error: `${firstLine(seen.err || seen.out) || NO_BOX}\nThe owner was not asked.${into ? "" : ` ${OPEN_FORM}`}` };
      if (!allowed()) return blocked;
      const card = ask(action, what || shop);
      if ("error" in card) return { ok: false, error: card.error };
      await hub.paymentAsk({ hatchling: core.id, by: hatchling.name ?? null, approval: card.id, card: chosen.id, shop, what, amount, currency });
      return { ok: false, ask: card };
    }
    const card = getApproval(core.sql, id);
    const payment = card ? await hub.payment(core.id, id) : null;
    if (!card || !payment || card.run !== run.id) return { ok: false, error: "That approval is not a payment of this run" };
    if (card.status === "waiting") return { ok: false, ask: card };
    if (card.status === "deny" || card.status === "expired") {
      await hub.paymentSettle(core.id, id, card.status === "deny" ? "denied" : "expired");
      return { ok: false, error: card.status === "deny" ? `denied${card.remark ? `\nThe owner added: ${card.remark}` : ""}` : "expired" };
    }
    if (!allowed()) return blocked;
    if ((body.shop != null && text(body.shop, 60) !== payment.shop) || (body.what != null && text(body.what, 300) !== payment.what) ||
        (body.currency != null && text(body.currency, 3).toUpperCase() !== payment.currency) ||
        (body.amount != null && (typeof body.amount !== "number" || round(body.amount) !== payment.amount)))
      return { ok: false, error: "The purchase changed. Ask again." };
    const was = getMeta<Fill>(core.sql, fillKey(id)) ?? { parts: [], tries: 0, calls: 0 };
    // Some of the card is in the page: the rest goes in on the same yes. Otherwise the yes is used here, once.
    const more = was.parts.length > 0;
    const done = left(was.parts, was.codeAtCheckout).length === 0 && !(into === "name" && !was.parts.includes("name"));
    if (more ? done || payment.state !== "filled" || spentUp(was) : !spend(core.sql, id, new Date())) {
      return { ok: false, error: `That payment ${payment.state === "failed" ? "failed" : more && !done ? "was tried too often" : "was filled already"}. Ask again for another.` };
    }
    const opened = await hub.walletOpen(core.id, id, more);
    if ("error" in opened) {
      if (!more) unspend(core.sql, id);
      return { ok: false, error: opened.error };
    }
    const typed = await core.machine.run(program, { stdin: JSON.stringify(opened.card) }).catch((cause) => ({ code: -1, out: "", err: errorText(cause) }));
    const said = firstLine(typed.code === 0 ? typed.out : typed.err || typed.out);
    const took = (/^parts:(.*)$/m.exec(typed.out)?.[1] ?? "").split(" ").filter((k) => Object.values(INTO).includes(k));
    // The program's own word that number, expiry and code are in is enough.
    const parts = [...new Set([...was.parts, ...took, ...(typed.code === 0 && !into ? ["number", "expiry", "cvc"] : [])])];
    const codeAtCheckout = opened.card.cvc === "";
    const rest = left(parts, codeAtCheckout);
    const fill: Fill = { codeAtCheckout, parts, tries: parts.length > was.parts.length ? 0 : was.tries + 1, calls: was.calls + 1 };
    setMeta(core.sql, fillKey(id), fill);
    const can = parts.length > 0 && usable(parts);
    track(core, id, parts.length > 0 && !can);
    if (!rest.length) {
      if (left(was.parts, was.codeAtCheckout).length) core.log("command", `Card typed in: ${payment.amount.toFixed(2)} ${payment.currency} at ${payment.shop}`, run.id);
      if (codeAtCheckout) return { ok: true, whole: false, filled: "Card number and expiry entered. If a security code is required, ask the owner to take over the screen and enter it directly at checkout. Never ask for the code in chat." };
      return { ok: true, whole: true, filled: said.slice(0, 300) };
    }
    const why = said || (parts.length ? "the card could not be typed in" : NO_BOX);
    const broke = ![0, NOTHING_TYPED, IN_PART].includes(typed.code);
    if (broke || spentUp(fill)) {
      core.log("error", `Card not typed at ${payment.shop}: ${why}`, run.id);
      // The number and expiry are in the page: the payment stays counted, as the card may pay where no code is asked.
      if (can) return { ok: false, error: `${why}\nThe card number and expiry are in the page, the security code is not. ${NO_CODE} If it has one, stop: nothing was paid. Tell the owner in these plain words: "I could not type the card's security code on ${payment.shop}'s page, so nothing was paid."` };
      track(core, id, false);
      await hub.paymentSettle(core.id, id, "failed", why);
      return { ok: false, error: `${why}\n${parts.length ? "The card was typed only in part" : "Nothing was typed"} and nothing was paid${broke ? "" : `, after ${fill.calls} tries`}. Stop trying. Tell the owner in these plain words: "I could not type the card on ${payment.shop}'s page, so nothing was paid."` };
    }
    if (!parts.length) {
      // Nothing reached the page, so the yes and the payment are as they were before the try.
      await hub.paymentPutBack(core.id, id);
      unspend(core.sql, id);
      core.log("error", `Card not typed at ${payment.shop}: ${why}`, run.id);
      return { ok: false, error: `${why}\nNothing was typed and nothing was paid. The owner's yes still holds.${into ? "" : ` ${OPEN_FORM}`} It will not ask the owner again.` };
    }
    // Some of the card is in the page. The rest goes in box by box, on the same yes.
    if (typed.code === 0) return { ok: true, whole: false, filled: `${said}\n${pointAt(rest)}` };
    return { ok: false, error: `${why}\nThe owner's yes still holds. ${pointAt(rest)} It will not ask the owner again.` };
  } catch (cause) {
    return { ok: false, error: errorText(cause) };
  }
}
