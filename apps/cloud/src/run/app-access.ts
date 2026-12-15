// Apps as a helper sees them (E7–E9). The brief, shell and MCP relay all use the same view.
import {
  appConnectionFacts, directBinding, levelOf, sameBinding, siteBinding, visibleConnection, visibleSite,
  type AppBinding, type AppInventory, type Hatchling,
} from "@egg/schema";
import type { Core } from "../core.ts";
import { mayReach } from "../net/policy.ts";
import type { Run } from "../store/runs.ts";
import { getMeta, setMeta, type Sql } from "../store/sql.ts";
import { workFor, type ChatWork, type DueWork } from "./work-queue.ts";

type Inventory = Partial<AppInventory>;
export type HelperApps = {
  facts: string;
  apps: { app: string; name: string; at: string }[] | null;
  sites: { site: string; at: string }[] | null;
};
export const ACCESS_CHANGED = "This task's app connection changed or is outside this helper's access. Check Apps again.";

export function bindingsFor(sql: Sql, run: string): AppBinding[] | undefined {
  const work = workFor(sql, run);
  return work?.trigger === "conversation" ? (JSON.parse(work.payload) as DueWork).appBindings : undefined;
}

export const permitted = (bindings: AppBinding[] | undefined, candidate: AppBinding) =>
  !bindings || bindings.some(b => sameBinding(b, candidate));

export const maySignIn = (h: Hatchling, site: string) =>
  levelOf(h, "signin") !== "never" && levelOf(h, "apps.read") !== "never" && mayReach(site, h.scope.internet, []).allow;

/** An older Hub or one unavailable store can still identify a connection. Missing lists stay unknown. */
async function inventory(hub: ReturnType<Core["hub"]>): Promise<Inventory> {
  try { return await hub.appAccess(); } catch {
    const [connections, logins] = await Promise.all([
      (async () => (await hub.connections()).connections)().catch(() => undefined),
      (async () => (await hub.logins()).logins)().catch(() => undefined),
    ]);
    return { connections, logins };
  }
}

/** Connection facts are shared. Only the routes a helper can use for this task are listed as tools. */
export function helperApps(h: Hatchling, inv: Inventory, request: string, bindings?: AppBinding[], starting = false): HelperApps {
  const { connections, logins } = inv;
  // The Mac may paraphrase an explicitly named private app as e.g. "find the sender".
  const selected = bindings?.flatMap(b => b.kind === "site" ? [b.id]
    : connections?.filter(c => sameBinding(b, directBinding(c))).map(c => c.name) ?? []) ?? [];
  const context = [request, ...selected].join("\n");
  const { facts } = appConnectionFacts(connections ?? [], logins ?? [], context, !!connections && !!logins);
  const canAct = levelOf(h, "apps.read") !== "never" || levelOf(h, "apps.change") !== "never";
  const apps = connections?.filter(c => canAct && c.state === "on" && permitted(bindings, directBinding(c))
    && visibleConnection(c, context)).map(c => ({ app: c.slug, name: c.name, at: c.at })) ?? null;
  const sites = logins?.filter(l => maySignIn(h, l.site) && permitted(bindings, siteBinding(l))
    && visibleSite(l.site, context)).map(l => ({ site: l.site, at: siteBinding(l).at })) ?? null;
  if (starting && bindings?.some(b => b.kind === "site"
    ? !sites?.some(s => s.site === b.id && s.at === b.at)
    : !apps?.some(a => a.app === b.id && a.at === b.at))) throw new Error(ACCESS_CHANGED);
  return { apps, sites, facts };
}

export async function readApps(core: Core, run: Run, starting = false): Promise<HelperApps> {
  const work = workFor(core.sql, run.id);
  // Earlier chat turns in the brief are not part of the owner's current request.
  const task = work?.trigger === "chat" ? (JSON.parse(work.payload) as ChatWork).texts.join("\n") : run.task ?? "";
  return helperApps(core.identity().hatchling, await inventory(core.hub()), task, bindingsFor(core.sql, run.id), starting);
}

/** Undefined on older runs, an empty array until a real open or action succeeds on new ones. */
export const appUses = (sql: Sql, run: string) => getMeta<AppBinding[]>(sql, "apps.uses." + run) ?? undefined;

/** Even a task without a Mac-supplied binding cannot switch accounts partway through. */
export function sameAccount(sql: Sql, run: string, use: AppBinding): boolean {
  return !appUses(sql, run)?.some(b => b.kind === use.kind && b.id === use.id && !sameBinding(b, use));
}

export function recordUse(sql: Sql, run: string, use: AppBinding): void {
  const uses = appUses(sql, run);
  if (uses && !uses.some(b => sameBinding(b, use))) setMeta(sql, "apps.uses." + run, [...uses, use]);
}

/** A phone reply goes straight to the owner without the Mac's delivery check (E8). */
export async function currentAppUses(core: Core, run: string): Promise<boolean> {
  const uses = appUses(core.sql, run);
  if (!uses?.length) return true;
  const { connections, logins } = await inventory(core.hub());
  return uses.every(b => b.kind === "site"
    ? logins?.some(l => sameBinding(b, siteBinding(l)))
    : connections?.some(c => c.state === "on" && sameBinding(b, directBinding(c))));
}
