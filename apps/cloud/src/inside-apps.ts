// A run acting in the apps the owner signed in to (plan/43-app-actions.md), from Opal's catalog
// (plan/58-connections.md). The Hub does the action; this decides whether the run may: the first read in an app
// waits for a card whose yes covers the conversation for 2 hours, and every action that changes something waits too.
import { levelOf, ACTION_ID, type Approval, type SourceAction } from "@egg/schema";
import { ACCESS_CHANGED, bindingsFor, readApps, recordUse, type HelperApps } from "./run/app-access.ts";
import { sha256 } from "./network/token.ts";
import type { Core } from "./core.ts";
import { errorText } from "./http.ts";
import { getApproval, hasRule, spend, yesInScope } from "./store/approvals.ts";
import { activeRun } from "./store/runs.ts";
import { getMeta, setMeta } from "./store/sql.ts";

/** Actions a run may do in all. */
export const APP_CALLS = 60;
/** How long a yes to use an app, or to sign in to a site, covers the conversation it was given in. */
export const YES_COVERS_MS = 2 * 60 * 60_000;
const NO_RUN = "No run is going. App actions belong to a run.";

export type AppAsk = { op?: unknown; app?: unknown; query?: unknown; action?: unknown; args?: unknown; approval?: unknown };
export type AppAnswer =
  | ({ ok: true } & HelperApps) | { ok: true; actions: SourceAction[] } | { ok: true; data: string }
  | { ok: false; error: string } | { ok: false; ask: Approval };
export type Ask = (action: string, detail: string) => Approval | { error: string };

const text = (x: unknown, max: number): string => (typeof x === "string" ? x.trim().slice(0, max) : "");
/** What the owner sees on a card: the action and its arguments, as they will be sent. */
const detailOf = (action: SourceAction, args: Record<string, unknown>): string => `${action.name}\n${JSON.stringify(args, null, 1)}`;
export const readAction = (a: SourceAction): string => `Use ${a.appName}`;
export const changeAction = (a: SourceAction): string => `${a.appName}: ${a.name}`;

export async function appCall(core: Core, ask: Ask, body: AppAsk, now: () => Date = () => new Date()): Promise<AppAnswer> {
  const run = activeRun(core.sql);
  if (!run || run.status !== "running") return { ok: false, error: NO_RUN };
  const hub = core.hub();
  try {
    if (body.op === "list") return { ok: true, ...await readApps(core, run) };
    const bindings = bindingsFor(core.sql, run.id);
    const direct = (app: string) => bindings?.find(b => b.kind === "direct" && b.id === app);
    const h = core.identity().hatchling;
    if (levelOf(h, "apps.read") === "never" && levelOf(h, "apps.change") === "never")
      return { ok: false, error: "This action is blocked in the helper’s access settings." };
    if (body.op === "find") {
      const app = text(body.app, 80);
      if (!/^[A-Za-z0-9_.-]{1,80}$/.test(app)) return { ok: false, error: "find: name an app the list gave" };
      const bound = direct(app);
      if (bindings && !bound) return { ok: false, error: ACCESS_CHANGED };
      return { ok: true, actions: await hub.appActions(app, text(body.query, 120), bound?.at) };
    }
    if (body.op !== "run") return { ok: false, error: "use list, find or run" };
    const slug = text(body.action, 170);
    const app = ACTION_ID.exec(slug)?.[1];
    if (!app) return { ok: false, error: "run: name an action find gave" };
    const bound = direct(app);
    if (bindings && !bound) return { ok: false, error: ACCESS_CHANGED };
    const args = body.args && typeof body.args === "object" && !Array.isArray(body.args) ? (body.args as Record<string, unknown>) : {};
    const action = await hub.appAction(slug, bound?.at);
    if (bound && (action?.stamp !== bound.at || action.app !== bound.id)) return { ok: false, error: ACCESS_CHANGED };
    if (!action) return { ok: false, error: `No action ${slug}. Find it first.` };
    // The visible detail may be shortened. Bind Once to the whole change, including the action id.
    const change = action.reads ? null : await sha256(JSON.stringify([slug, action.stamp, args]));
    if (activeRun(core.sql)?.id !== run.id) return { ok: false, error: NO_RUN };
    if (levelOf(core.identity().hatchling, action.reads ? "apps.read" : "apps.change") === "never")
      return { ok: false, error: "This action is blocked in the helper’s access settings." };
    const { sql } = core;
    const reads = `apps.read.${run.id}`, count = `apps.n.${run.id}`;
    const connection = JSON.stringify([action.app, action.stamp]);
    let allowed = getMeta<string[]>(sql, reads) ?? [];
    // A yes to use this app in this conversation, not long ago, covers this run too.
    const said = action.reads && run.scope && yesInScope(sql, run.scope, readAction(action), connection, now(), YES_COVERS_MS);
    if (said && !allowed.includes(connection)) {
      allowed = [...allowed, connection];
      setMeta(sql, reads, allowed);
    }
    const needed = action.reads
      ? (allowed.includes(connection) || hasRule(sql, readAction(action)) ? null : readAction(action))
      : (hasRule(sql, changeAction(action)) ? null : changeAction(action));
    if (needed) {
      const id = text(body.approval, 40);
      if (!id) {
        const card = ask(needed, `${detailOf(action, args)}${action.reads && run.scope ? "\nCovers this conversation for 2 hours" : ""}`);
        if ("error" in card) return { ok: false, error: card.error };
        if (card.status !== "always") {
          setMeta(sql, "apps.approval." + card.id, change ?? connection);
          return { ok: false, ask: card };
        }
      } else {
        const card = getApproval(sql, id);
        if (!card || card.run !== run.id || card.action !== needed) return { ok: false, error: "That approval is for something else" };
        if (card.status === "waiting") return { ok: false, ask: card };
        if (card.status === "deny") return { ok: false, error: `denied${card.remark ? `\nThe owner added: ${card.remark}` : ""}` };
        if (card.status === "expired") return { ok: false, error: "expired" };
        if (getMeta(sql, "apps.approval." + id) !== (change ?? connection)) return { ok: false, error: "The action changed. Ask again." };
        if (!spend(sql, card.id, now())) return { ok: false, error: "That approval was used already. Ask again." };
      }
      if (action.reads) setMeta(sql, reads, [...allowed, connection]);
    }
    const n = (getMeta<number>(sql, count) ?? 0) + 1;
    if (n > APP_CALLS) return { ok: false, error: `${APP_CALLS} app actions is the most for one run` };
    setMeta(sql, count, n);
    const ran = await hub.appRun(action, args);
    if (ran.ok && action.stamp) recordUse(sql, run.id, { kind: "direct", id: action.app, at: action.stamp });
    core.log("command", `${changeAction(action)}${ran.ok ? "" : `: ${ran.data.slice(0, 120)}`}`, run.id);
    return ran.ok ? { ok: true, data: ran.data } : { ok: false, error: ran.data };
  } catch (cause) {
    return { ok: false, error: errorText(cause) };
  }
}
