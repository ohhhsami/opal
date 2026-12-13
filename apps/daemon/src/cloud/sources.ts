// Events in apps that start routines (plan/41-app-events.md). The source and the owner's key live in a cloud
// worker: the owner's own, else the shared one (reach.ts). This side passes the key up once, lists apps and their events for the routine editor and for hatchlings,
// checks an app trigger with its source before it is saved, and shows the owner where to connect an app.
import { fitSettings, type Hatchling, type Routine, SOURCE_INFO, type SourceAction, type SourceApp, type SourceAppDetail, type SourceName, type SourceRan, SOURCES, type SourceState, type SourceTriggerState } from "@egg/schema";
import { z } from "zod";
import { HttpError, type Router } from "../http/router.ts";
import type { EggTool } from "../runs/driver.ts";
import type { Services } from "../services.ts";

/** `own` on the owner's own cloud. Only there can an app's event start a routine: that needs a helper's cloud computer. */
export type SourcesStatus = { cloud: boolean; own: boolean; sources: SourceState[] };
/** An app trigger as the owner or a hatchling wrote it: no id for a new one, and no name, which the source gives. */
export type AppTriggerInput = { id?: string; kind: "app"; source?: SourceName; app: string; event: string; name?: string; settings?: Record<string, unknown> };

/** What the worker said, in the owner's words. */
function said(e: Error): string {
  let text = e.message;
  try { text = (JSON.parse(/\{.*\}/s.exec(e.message)?.[0] ?? "") as { error?: string }).error ?? text; } catch { /* Not the worker's own answer. */ }
  return text.slice(0, 160) || "The cloud did not answer";
}

export class Sources {
  private s: Services;
  constructor(services: Services) { this.s = services; }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const reach = this.s.reach;
    if (!reach.connected) throw new Error("Set up the cloud first");
    // Nothing is kept on the shared worker yet, so no key is: said in the worker's own words, without asking it.
    if (!reach.begun && method === "GET") throw new Error("Add the key first");
    return reach.call<T>(method, path, body).catch((e: Error) => { throw new Error(said(e)); });
  }
  private at = (source: SourceName, rest = ""): string => `/sources/${source}${rest}`;

  async status(): Promise<SourcesStatus> {
    const reach = this.s.reach, own = reach.own;
    if (!reach.connected) return { cloud: false, own, sources: [] };
    if (!reach.begun) return { cloud: true, own, sources: SOURCES.map((source) => ({ source, connected: false, shown: null, deliveries: 0, triggers: [] })) };
    return { cloud: true, own, sources: (await this.call<{ sources?: SourceState[] }>("GET", "/sources")).sources ?? [] };
  }

  /** Hands what the owner typed to the worker, which checks it with the source and keeps it. This Mac keeps nothing. */
  async connect(source: SourceName, fields: Record<string, string>): Promise<SourcesStatus> {
    await this.call("PUT", this.at(source), { fields });
    this.s.heartbeat.apps.clear("composio");
    return this.status();
  }

  async remove(source: SourceName): Promise<SourcesStatus> {
    await this.call("DELETE", this.at(source));
    this.s.heartbeat.apps.clear("composio");
    return this.status();
  }

  /** Apps with events, for a routine's trigger. With `all`, every app the source signs in to: plan/43-app-actions.md. */
  async apps(source: SourceName, search: string, all = false): Promise<SourceApp[]> {
    return (await this.call<{ apps?: SourceApp[] }>("GET", this.at(source, `/apps?q=${encodeURIComponent(search.slice(0, 60))}${all ? "&all=1" : ""}`))).apps ?? [];
  }

  /** The apps the owner signed in to, which cloud hatchlings may act in. */
  async signedIn(source: SourceName, heartbeat = false): Promise<SourceApp[]> {
    return (await this.call<{ apps?: SourceApp[] }>("GET", this.at(source, heartbeat ? "/signed-in?heartbeat=1" : "/signed-in"))).apps ?? [];
  }

  app(source: SourceName, app: string): Promise<SourceAppDetail> {
    return this.call<SourceAppDetail>("GET", this.at(source, `/apps/${encodeURIComponent(app)}`));
  }

  /** Where the owner signs in to an app. */
  async link(source: SourceName, app: string): Promise<string> {
    return (await this.call<{ url: string }>("POST", this.at(source, `/apps/${encodeURIComponent(app)}/link`))).url;
  }

  /** What can be done in an app the owner signed in to: plan/43-app-actions.md. */
  async actions(app: string, query: string): Promise<SourceAction[]> {
    return (await this.call<{ actions?: SourceAction[] }>("GET", `/actions?app=${encodeURIComponent(app)}&q=${encodeURIComponent(query.slice(0, 120))}`)).actions ?? [];
  }

  /** Does one as the owner's account. Whether Opal may is decided before this: its app tool. */
  run(action: string, args: Record<string, unknown>, readApp?: string, stamp?: string): Promise<SourceRan> {
    return this.call<SourceRan>("POST", `/actions/${encodeURIComponent(action)}`, { args, ...(readApp ? { readApp, stamp } : {}) });
  }

  /** Where each of a hatchling's app triggers stands at its source, by trigger id. Empty when the cloud cannot say. */
  async states(h: Hatchling): Promise<Record<string, SourceTriggerState>> {
    const { sources } = await this.status().catch((): SourcesStatus => ({ cloud: false, own: false, sources: [] }));
    return Object.fromEntries(sources.flatMap((x) => x.triggers.filter((t) => t.hatchling === h.id).map((t) => [t.trigger, t.state])));
  }

  /**
   * An app trigger as it will be saved: the event and its settings checked with the source, and named by it. One
   * the routine already has, unchanged, is kept without asking, so pausing a routine needs no cloud.
   */
  async fit(t: AppTriggerInput, before?: Routine): Promise<AppTriggerInput> {
    const source = t.source ?? "composio";
    if (!(SOURCES as readonly string[]).includes(source)) throw new Error("No such source");
    const app = String(t.app ?? "").trim(), event = String(t.event ?? "").trim();
    if (!app || !event) throw new Error("An app trigger names its app and its event");
    const was = before?.when.find((x) => x.id === t.id);
    if (was?.kind === "app" && was.source === source && was.app === app && was.event === event && JSON.stringify(was.settings ?? {}) === JSON.stringify(t.settings ?? {})) return { ...was };
    const detail = await this.app(source, app).catch((e: Error) => { throw new Error(e.message === "Add the key first" ? `Add the ${SOURCE_INFO[source].name} key in Settings, Apps, first` : e.message); });
    const found = detail.events.find((e) => e.event.toLowerCase() === event.toLowerCase());
    if (!found) throw new Error(`${detail.name} has no event ${event}. It has: ${detail.events.map((e) => e.event).slice(0, 20).join(", ") || "none"}`);
    const settings = fitSettings(found.fields, t.settings);
    return { id: t.id, kind: "app", source, app: detail.app, event: found.event, name: `${detail.name}: ${found.name}`.slice(0, 60), ...(Object.keys(settings).length ? { settings } : {}) };
  }

  /** The apps this routine waits for that the owner has not signed in to. The owner is shown where to connect each. */
  async askToConnect(h: Hatchling, routine: Routine): Promise<string[]> {
    const names: string[] = [];
    const seen = new Set<string>();
    for (const t of routine.when) {
      if (t.kind !== "app" || seen.has(`${t.source}/${t.app}`)) continue;
      seen.add(`${t.source}/${t.app}`);
      const detail = await this.app(t.source, t.app).catch(() => null);
      if (!detail || detail.connected) continue;
      names.push(detail.name);
      this.s.egg.stream.emit({ type: "connect-app", hatchling: h.id, source: t.source, app: t.app, name: detail.name });
    }
    return names;
  }
}

/** What a run calls to see which apps can start a routine, and what can happen in one. */
export function appsTool(s: Services): EggTool {
  return {
    name: "apps", label: (a) => (a.app ? `looking at ${String(a.app)}` : "looking for apps"),
    description: "Apps whose events can start a routine: new mail, a calendar event, a message, a new issue, a payment. {search?} lists apps by name. {app} lists that app's events, each with its settings, and whether the user has connected the app. Then give routine a trigger {kind:\"app\", app, event, settings?}. Only the user connects an app; you never sign in for them.",
    shape: { search: z.string().max(60).optional(), app: z.string().max(80).optional() },
    handler: async (a) => {
      const source: SourceName = "composio";
      try {
        if (typeof a.app === "string" && a.app.trim()) {
          const d = await s.sources.app(source, a.app.trim());
          const field = (f: SourceAppDetail["events"][number]["fields"][number]) => `${f.key}${f.required ? "" : "?"}: ${f.type === "choice" ? (f.options ?? []).join("|") : f.type}${f.value === undefined ? "" : ` = ${JSON.stringify(f.value)}`}`;
          const events = d.events.map((e) => `${e.event} (${e.name})${e.fields.length ? ` {${e.fields.map(field).join(", ")}}` : ""}`);
          return `${d.name} (${d.app}), ${d.connected ? "connected" : "not connected yet: the user connects it when you save a routine that needs it"}.\n${events.join("\n") || "It has no events."}`;
        }
        const apps = await s.sources.apps(source, typeof a.search === "string" ? a.search : "");
        return apps.length ? apps.map((x) => `${x.name} (${x.app})`).join(", ") : "No app by that name.";
      } catch (e) {
        const text = (e as Error).message;
        return text === "Add the key first" ? `No ${SOURCE_INFO[source].name} key yet. Tell the user to add one in Settings, Apps. Only they can.` : `Not found: ${text}`;
      }
    },
  };
}

export function sourceRoutes(r: Router, services: () => Services): void {
  const sources = () => services().sources;
  const source = (name: string | undefined): SourceName => {
    if (!(SOURCES as readonly string[]).includes(name ?? "")) throw new HttpError(404, "No such source");
    return name as SourceName;
  };
  const app = (name: string | undefined): string => {
    if (!/^[A-Za-z0-9_.-]{1,80}$/.test(name ?? "")) throw new HttpError(404, "No such app");
    return name!;
  };
  const call = <T>(work: Promise<T>): Promise<T> => work.catch((e: Error) => { throw e instanceof HttpError ? e : new HttpError(409, e.message.slice(0, 160)); });
  const trimmed = (fields: unknown): Record<string, string> => Object.fromEntries(Object.entries(fields && typeof fields === "object" ? fields : {}).map(([k, v]) => [k, String(v ?? "").trim()]));
  r.get("/api/sources", () => call(sources().status()));
  r.post("/api/sources/:source", async (c) => { const { fields } = await c.body<{ fields?: unknown }>(); return call(sources().connect(source(c.params.source), trimmed(fields))); });
  r.delete("/api/sources/:source", (c) => call(sources().remove(source(c.params.source))));
  r.get("/api/sources/:source/apps", (c) => call(sources().apps(source(c.params.source), c.query.get("q") ?? "", c.query.get("all") === "1").then((apps) => ({ apps }))));
  // Acting in an app the owner signed in to. Opal reaches these through its app tool; with delegateOnly it hands the work to a helper instead.
  r.get("/api/apps/actions", (c) => call(sources().actions(app(c.query.get("app") ?? ""), c.query.get("q") ?? "").then((actions) => ({ actions }))));
  r.post("/api/apps/run", async (c) => {
    const b = await c.body<{ action?: unknown; args?: unknown }>();
    const action = typeof b.action === "string" && /^[A-Za-z0-9_]{1,120}$/.test(b.action) ? b.action : null;
    if (!action) throw new HttpError(400, "Name an action, as GET /api/apps/actions shows it");
    const args = b.args && typeof b.args === "object" && !Array.isArray(b.args) ? (b.args as Record<string, unknown>) : {};
    return call(sources().run(action, args));
  });
  r.get("/api/sources/:source/signed-in", (c) => call(sources().signedIn(source(c.params.source)).then((apps) => ({ apps }))));
  r.get("/api/sources/:source/apps/:app", (c) => call(sources().app(source(c.params.source), app(c.params.app))));
  r.post("/api/sources/:source/apps/:app/link", (c) => call(sources().link(source(c.params.source), app(c.params.app)).then((url) => ({ url }))));
}
