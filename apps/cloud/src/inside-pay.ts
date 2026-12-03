// A run paying at a shop (plan/44-wallet.md). The first call asks the owner, with the amount and the shop. The
// second, after Once, has the worker type the card into the checkout open in the machine's browser. The run never
// holds the card: it goes from the Hub to a program in the machine on its input.
import { payAction, round, type Approval } from "@egg/schema";
import type { Core } from "./core.ts";
import { errorText } from "./http.ts";
import type { Ask } from "./inside-apps.ts";
import { BIN } from "./machine/env.ts";
import { getApproval, spend } from "./store/approvals.ts";
import { activeRun } from "./store/runs.ts";

export type PayAsk = { amount?: unknown; currency?: unknown; shop?: unknown; what?: unknown; card?: unknown; approval?: unknown };
export type PayAnswer = { ok: true; filled: string } | { ok: false; error: string } | { ok: false; ask: Approval };

const USAGE = `usage: egg-pay <amount> <currency> "<shop>" "<what>" [--card <last four>]`;
const text = (x: unknown, max: number): string => (typeof x === "string" ? x.trim().replace(/\s+/g, " ").slice(0, max) : "");

export async function payCall(core: Core, ask: Ask, body: PayAsk): Promise<PayAnswer> {
  const run = activeRun(core.sql);
  if (!run || run.status !== "running") return { ok: false, error: "No run is going. Paying belongs to a run." };
  const hub = core.env.HUB.getByName("egg");
  const { hatchling } = core.identity();
  try {
    const id = text(body.approval, 40);
    if (!id) {
      const amount = typeof body.amount === "number" ? round(body.amount) : Number.NaN;
      const currency = text(body.currency, 3).toUpperCase(), shop = text(body.shop, 60), what = text(body.what, 300);
      if (!(amount > 0) || !/^[A-Z]{3}$/.test(currency) || !shop) return { ok: false, error: USAGE };
      const chosen = await hub.walletCheck(amount, currency, text(body.card, 40));
      if ("error" in chosen) return { ok: false, error: chosen.error };
      const card = ask(payAction(amount, currency, shop, chosen.label), what || shop);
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
    if (!spend(core.sql, id, new Date())) return { ok: false, error: "That payment was filled already. Ask again for another." };
    const opened = await hub.walletOpen(core.id, id);
    if ("error" in opened) return { ok: false, error: opened.error };
    const typed = await core.machine.run(["node", `${BIN}/egg-card.mjs`], { stdin: JSON.stringify(opened.card) });
    if (typed.code !== 0) {
      const why = (typed.err || typed.out).trim().split("\n")[0]?.slice(0, 200) || "the card could not be typed in";
      await hub.paymentSettle(core.id, id, "failed", why);
      core.log("error", `Payment at ${payment.shop} not filled: ${why}`, run.id);
      return { ok: false, error: why };
    }
    core.log("command", `Card typed in: ${payment.amount.toFixed(2)} ${payment.currency} at ${payment.shop}`, run.id);
    return { ok: true, filled: typed.out.trim().slice(0, 300) };
  } catch (cause) {
    return { ok: false, error: errorText(cause) };
  }
}
