// Acting in the apps the owner signed in to (plan/43-app-actions.md), for the Hub. The same key and the same
// sign-ins as app events: nothing here is kept apart from them. Whether a run may do an action is decided by its
// own object (inside-apps.ts); this only does it.
import type { SourceAction, SourceApp, SourceName, SourceRan } from "@egg/schema";
import type { Held } from "./app-events.ts";
import { SourceError, type Source } from "./source.ts";

/** Apps connected from Opal's own catalog (plan/58-connections.md): used the same way, beside Composio's. */
export type Connected = {
  signedIn(): SourceApp[];
  has(app: string): boolean;
  actions(app: string, query: string): Promise<SourceAction[]>;
  action(id: string): Promise<SourceAction | null>;
  run(action: SourceAction, args: Record<string, unknown>): Promise<SourceRan>;
};

export type AppActionsDeps = {
  held(source: SourceName): Promise<Held | null>;
  source(name: SourceName): Source;
  connections?: Connected;
};

/** A result past this is cut. What a run reads is data, and a whole inbox is not. */
export const RAN_MAX = 20_000;
/** How many signed-in apps are named at once. */
const NAMED = 30;

export class AppActions {
  readonly #d: AppActionsDeps;
  constructor(deps: AppActionsDeps) { this.#d = deps; }

  /** The apps the owner signed in to, with their names. Empty with no key. */
  async signedIn(source: SourceName): Promise<SourceApp[]> {
    const held = await this.#d.held(source);
    if (!held) return [];
    const src = this.#d.source(source);
    const slugs = (await src.signedIn(held.creds, held.user)).slice(0, NAMED);
    const named = await Promise.all(slugs.map((slug) => src.app(held.creds, slug).catch(() => null)));
    return slugs.map((slug, i) => named[i] ?? { app: slug, name: slug, logo: null });
  }

  /** Every app the owner connected, by any way: the catalog's first, then Composio's not already there. */
  async all(): Promise<SourceApp[]> {
    const own = this.#d.connections?.signedIn() ?? [];
    const composio = await this.signedIn("composio").catch(() => []);
    return [...own, ...composio.filter((a) => !own.some((o) => o.app === a.app))];
  }

  async actions(source: SourceName, app: string, query: string): Promise<SourceAction[]> {
    if (this.#d.connections?.has(app)) return this.#d.connections.actions(app, query.trim().slice(0, 120));
    const held = await this.#need(source);
    return this.#d.source(source).actions(held.creds, app, query.trim().slice(0, 120));
  }

  async action(source: SourceName, action: string): Promise<SourceAction | null> {
    if (action.includes(".")) return this.#d.connections?.action(action) ?? null;
    const held = await this.#need(source);
    return this.#d.source(source).action(held.creds, action);
  }

  /** Does it as the owner's account in that app. Not signed in, it says so in the owner's words. */
  async run(source: SourceName, action: SourceAction, args: Record<string, unknown>): Promise<SourceRan> {
    if (action.action.includes(".")) return this.#d.connections ? this.#d.connections.run(action, args) : { ok: false, data: `${action.appName} is not connected` };
    const held = await this.#need(source);
    const src = this.#d.source(source);
    const account = await src.account(held.creds, held.user, action.app);
    if (!account) return { ok: false, data: `${action.appName} is not signed in to. The owner connects it in Settings, Apps.` };
    const ran = await src.run(held.creds, held.user, account, action.action, args);
    return ran.data.length > RAN_MAX ? { ok: ran.ok, data: `${ran.data.slice(0, RAN_MAX)}\n[cut at ${RAN_MAX} characters]` } : ran;
  }

  async #need(source: SourceName): Promise<Held> {
    const held = await this.#d.held(source);
    if (!held) throw new SourceError("No such app connected. The owner connects apps in Settings, Apps.");
    return held;
  }
}
