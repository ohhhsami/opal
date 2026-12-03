// A run acting in the apps the owner signed in to (plan/43-app-actions.md). The Hub does the action; this decides
// whether the run may: the first read in an app in a run, and every action that changes something, wait for a card.
import type { Approval, SourceAction, SourceApp } from "@egg/schema";
import type { Core } from "./core.ts";
import { errorText } from "./http.ts";
import { getApproval, hasRule, spend } from "./store/approvals.ts";
import { activeRun } from "./store/runs.ts";
import { getMeta, setMeta } from "./store/sql.ts";

/** Actions a run may do in all. */
export const APP_CALLS = 60;
const NO_RUN = "No run is going. App actions belong to a run.";

export type AppAsk = { op?: unknown; app?: unknown; query?: unknown; action?: unknown; args?: unknown; approval?: unknown };
export type AppAnswer =
  | { ok: true; apps: SourceApp[] } | { ok: true; actions: SourceAction[] } | { ok: true; data: string }
  | { ok: false; error: string } | { ok: false; ask: Approval };
export type Ask = (action: string, detail: string) => Approval | { error: string };

const text = (x: unknown, max: number): string => (typeof x === "string" ? x.trim().slice(0, max) : "");
/** What the owner sees on a card: the action and its arguments, as they will be sent. */
const detailOf = (action: SourceAction, args: Record<string, unknown>): string => `${action.name}\n${JSON.stringify(args, null, 1)}`;
export const readAction = (a: SourceAction): string => `Use ${a.appName}`;
export const changeAction = (a: SourceAction): string => `${a.appName}: ${a.name}`;

export async function appCall(core: Core, ask: Ask, body: AppAsk): Promise<AppAnswer> {
  const run = activeRun(core.sql);
  if (!run || run.status !== "running") return { ok: false, error: NO_RUN };
  const hub = core.env.HUB.getByName("egg");
  try {
    if (body.op === "list") return { ok: true, apps: await hub.appsSignedIn() };
    if (body.op === "find") {
      const app = text(body.app, 80);
      if (!/^[A-Za-z0-9_.-]{1,80}$/.test(app)) return { ok: false, error: "find: name an app, as egg-app list shows it" };
      return { ok: true, actions: await hub.appActions(app, text(body.query, 120)) };
    }
    if (body.op !== "run") return { ok: false, error: "use list, find or run" };
    const slug = text(body.action, 120);
    if (!/^[A-Za-z0-9_]{1,120}$/.test(slug)) return { ok: false, error: "run: name an action, as egg-app find shows it" };
    const args = body.args && typeof body.args === "object" && !Array.isArray(body.args) ? (body.args as Record<string, unknown>) : {};
    const action = await hub.appAction(slug);
    if (!action) return { ok: false, error: `No action ${slug}. Look with egg-app find.` };
    const { sql } = core;
    const reads = `apps.read.${run.id}`, count = `apps.n.${run.id}`;
    const allowed = getMeta<string[]>(sql, reads) ?? [];
    const needed = action.reads
      ? (allowed.includes(action.app) || hasRule(sql, readAction(action)) ? null : readAction(action))
      : (hasRule(sql, changeAction(action)) ? null : changeAction(action));
    if (needed) {
      const id = text(body.approval, 40);
      if (!id) {
        const card = ask(needed, detailOf(action, args));
        if ("error" in card) return { ok: false, error: card.error };
        if (card.status !== "always") return { ok: false, ask: card };
      } else {
        const card = getApproval(sql, id);
        if (!card || card.run !== run.id || card.action !== needed) return { ok: false, error: "That approval is for something else" };
        if (card.status === "waiting") return { ok: false, ask: card };
        if (card.status === "deny") return { ok: false, error: `denied${card.remark ? `\nThe owner added: ${card.remark}` : ""}` };
        if (card.status === "expired") return { ok: false, error: "expired" };
        if (!spend(sql, card.id, new Date())) return { ok: false, error: "That approval was used already. Ask again." };
      }
      if (action.reads) setMeta(sql, reads, [...allowed, action.app]);
    }
    const n = (getMeta<number>(sql, count) ?? 0) + 1;
    if (n > APP_CALLS) return { ok: false, error: `${APP_CALLS} app actions is the most for one run` };
    setMeta(sql, count, n);
    const ran = await hub.appRun(action, args);
    core.log("command", `${changeAction(action)}${ran.ok ? "" : `: ${ran.data.slice(0, 120)}`}`, run.id);
    return ran.ok ? { ok: true, data: ran.data } : { ok: false, error: ran.data };
  } catch (cause) {
    return { ok: false, error: errorText(cause) };
  }
}
