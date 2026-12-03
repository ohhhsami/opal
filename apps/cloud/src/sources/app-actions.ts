// Acting in the apps the owner signed in to (plan/43-app-actions.md), for the Hub. The same key and the same
// sign-ins as app events: nothing here is kept apart from them. Whether a run may do an action is decided by its
// own object (inside-apps.ts); this only does it.
import type { SourceAction, SourceApp, SourceName, SourceRan } from "@egg/schema";
import type { Held } from "./app-events.ts";
import { SourceError, type Source } from "./source.ts";

export type AppActionsDeps = {
  held(source: SourceName): Promise<Held | null>;
  source(name: SourceName): Source;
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

  async actions(source: SourceName, app: string, query: string): Promise<SourceAction[]> {
    const held = await this.#need(source);
    return this.#d.source(source).actions(held.creds, app, query.trim().slice(0, 120));
  }

  async action(source: SourceName, action: string): Promise<SourceAction | null> {
    const held = await this.#need(source);
    return this.#d.source(source).action(held.creds, action);
  }

  /** Does it as the owner's account in that app. Not signed in, it says so in the owner's words. */
  async run(source: SourceName, action: SourceAction, args: Record<string, unknown>): Promise<SourceRan> {
    const held = await this.#need(source);
    const src = this.#d.source(source);
    const account = await src.account(held.creds, held.user, action.app);
    if (!account) return { ok: false, data: `${action.appName} is not signed in to. The owner connects it in Settings, Apps.` };
    const ran = await src.run(held.creds, held.user, account, action.action, args);
    return ran.data.length > RAN_MAX ? { ok: ran.ok, data: `${ran.data.slice(0, RAN_MAX)}\n[cut at ${RAN_MAX} characters]` } : ran;
  }

  async #need(source: SourceName): Promise<Held> {
    const held = await this.#d.held(source);
    if (!held) throw new SourceError("No apps: the owner has not added the Composio key");
    return held;
  }
}
