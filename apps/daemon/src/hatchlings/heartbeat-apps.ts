// Background reads are a workspace choice, bound to one app, account and cloud connection.
import { heartbeatAppUrl } from "@egg/schema";
import { createHash } from "node:crypto";
import type { Services } from "../services.ts";
import { HttpError, type Router } from "../http/router.ts";
import type { NudgeDraft } from "./nudges.ts";
import { appFacts, appNames, appRead, type BeatApp } from "./heartbeat-app-facts.ts";
import { catalogHeartbeatApps, catalogHeartbeatFacts } from "./heartbeat-catalog.ts";

export const heartbeatAppNames = { ...appNames, linear: "Linear" };
type App = keyof typeof heartbeatAppNames;
type Connection = { app: "linear" | "github"; via: "catalog"; stamp: string } | { app: BeatApp; via: "composio"; stamp: string };
type Inventory = { catalog: Connection[] | null; composio: Connection[] | null };
const origins: Record<App, string> = { gmail: "https://mail.google.com", googlecalendar: "https://calendar.google.com", github: "https://github.com", linear: "https://linear.app" };
const APPS = Object.keys(heartbeatAppNames) as App[];
export function isHeartbeatApp(app: unknown): app is App {
  return typeof app === "string" && Object.hasOwn(heartbeatAppNames, app);
}
const grant = (app: App) => "heartbeat:grant:" + app;
const keyOf = (mark: string, c: Connection) => c.via + ":" + createHash("sha256").update(JSON.stringify([mark, c])).digest("hex");

export class HeartbeatApps {
  private readonly s: Services;
  constructor(s: Services) { this.s = s; }

  private async inventory(): Promise<Inventory> {
    if (!this.s.reach.begun) return { catalog: [], composio: [] };
    const [catalog, composio] = await Promise.all([
      catalogHeartbeatApps(this.s).then(apps => apps.map(({ app, stamp }) => ({ app, via: "catalog" as const, stamp }))).catch(() => null),
      this.s.sources.signedIn("composio", true).then(apps => {
        if (apps.some(a => Object.hasOwn(appNames, a.app) && !a.stamp)) return null;
        return apps.flatMap(a => isHeartbeatApp(a.app) && a.app !== "linear" && a.stamp ? [{ app: a.app, stamp: a.stamp, via: "composio" as const }] : []);
      }).catch(() => null),
    ]);
    return { catalog, composio };
  }

  private async choices() {
    const mark = this.s.reach.mark;
    const before = new Map(APPS.map(app => [app, this.s.egg.db.meta(grant(app))]));
    const inventory = await this.inventory();
    if (this.s.reach.mark !== mark) throw new HttpError(409, "Cloud connection changed");
    const connections = [...(inventory.catalog ?? []), ...(inventory.composio ?? [])];
    const apps = APPS.flatMap(app => {
      const saved = this.s.egg.db.meta(grant(app));
      const selected = connections.find(c => c.app === app);
      const accessible = selected ? keyOf(mark, selected) : undefined;
      const previousUnavailable = saved?.startsWith("catalog:") ? !inventory.catalog : !inventory.composio;
      // A temporary outage keeps the grant available to revoke. A confirmed change needs a new choice.
      const unknown = !!saved && previousUnavailable && saved !== accessible;
      if (saved && saved === before.get(app) && saved !== accessible && !unknown) this.forget(app);
      if (!selected && !unknown) return [];
      return [{ app, name: heartbeatAppNames[app], enabled: !!saved && (saved === accessible || unknown), selected: unknown ? undefined : selected }];
    });
    return { available: inventory.catalog !== null && inventory.composio !== null, apps };
  }

  async status() {
    const { available, apps } = await this.choices();
    return { workspace: this.s.personal.workspaceId, available, apps: apps.map(({ selected, ...row }) => ({
      ...row, connection: selected ? keyOf(this.s.reach.mark, selected) : null,
    })) };
  }

  async set(app: App, enabled: boolean, connection?: string) {
    if (enabled) {
      const { apps } = await this.choices();
      const selected = apps.find(row => row.app === app)?.selected;
      if (!selected) throw new HttpError(409, "Connect " + heartbeatAppNames[app] + " first");
      if (keyOf(this.s.reach.mark, selected) !== connection) throw new HttpError(409, "The app connection changed. Refresh the app list.");
      this.s.egg.db.setMeta(grant(app), connection);
    } else {
      this.forget(app);
    }
    return this.status();
  }

  private forget(app: App): void {
    this.s.egg.db.run("DELETE FROM meta WHERE key=?", grant(app));
    this.s.nudges.withdrawApp(origins[app]);
  }

  clear(via?: Connection["via"], slug?: string): void {
    for (const app of APPS) {
      if (slug && slug !== app) continue;
      if (!via || this.s.egg.db.meta(grant(app))?.startsWith(via + ":")) this.forget(app);
    }
  }

  async check(now: Date, priorities: string[]): Promise<NudgeDraft[]> {
    const active = () => this.s.settings.heartbeat !== false && this.s.reach.begun;
    if (!active() || !APPS.some(app => this.s.egg.db.meta(grant(app)))) return [];
    const { apps } = await this.choices();
    const results = await Promise.all(apps.map(async ({ selected, enabled }) => {
      if (!selected || !enabled) return [];
      const { app, stamp } = selected;
      const allowed = () => active() && this.s.egg.db.meta(grant(app)) === keyOf(this.s.reach.mark, selected);
      try {
        if (!allowed()) return [];
        if (selected.via === "catalog") {
          const facts = await catalogHeartbeatFacts(this.s, selected.app, now, priorities, allowed, stamp);
          return facts.map(f => ({ app, allowed, ...f }));
        }
        const { action, search, args } = appRead(selected.app, now);
        const actions = await this.s.sources.actions(app, search);
        if (!actions.some(a => a.reads === true && a.app.toLowerCase() === app && a.action === action) || !allowed()) return [];
        const response = await this.s.sources.run(action, args, app, stamp);
        return response.ok ? appFacts(selected.app, response.data, now, priorities).map(f => ({ app, allowed, ...f })) : [];
      } catch { return []; }
    }));
    const seen = new Set(this.s.nudges.recent(now).map(n => n.appUrl));
    const drafts: NudgeDraft[] = [];
    for (const item of results.flat().sort((a, b) => b.score - a.score)) {
      if (!heartbeatAppUrl(item.url) || seen.has(item.url) || !item.allowed()) continue;
      seen.add(item.url);
      drafts.push({ kind: "do", title: item.title, detail: item.detail.slice(0, 200), label: "Open " + heartbeatAppNames[item.app],
        hatchlings: ["h_first"], task: "", opens: { kind: "app", id: item.url } });
    }
    return drafts;
  }
}

export function heartbeatAppRoutes(r: Router, services: () => Services) {
  r.get("/api/heartbeat/apps", () => services().heartbeat.apps.status());
  r.post("/api/heartbeat/apps", async c => {
    const body = await c.body();
    if (!isHeartbeatApp(body?.app) || typeof body.enabled !== "boolean") throw new HttpError(400, "Choose an app and turn it on or off");
    const s = services();
    if (body.workspace !== s.personal.workspaceId) throw new HttpError(409, "Workspace changed");
    return s.heartbeat.apps.set(body.app, body.enabled, typeof body.connection === "string" ? body.connection : undefined);
  });
}
