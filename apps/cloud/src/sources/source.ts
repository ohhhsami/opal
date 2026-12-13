// The one shape every source of app events has (plan/41-app-events.md). A source knows its provider: which apps
// and events it has, how the owner signs in to an app, how a trigger is made and removed there, and how to prove a
// delivery came from it. Which hatchling a delivery wakes, duplicates and limits are shared: sources/app-events.ts.
import type { SourceAction, SourceApp, SourceEvent, SourceRan, TriggerSettings } from "@egg/schema";
import type { Hooked } from "../channels/adapter.ts";

/** The owner's key, plus what connecting added (the delivery secret). Sealed as one value. */
export type SourceCreds = Record<string, string>;
/** `shown` is public: a name for the account, never the key. */
export type SourceConnected = { creds: SourceCreds; shown: string };
/** What the owner waits for, in the source's own words. */
export type SourceAsk = { app: string; event: string; settings: TriggerSettings };

/**
 * One event, already known to be from the source. `id` is the same when the source sends it again. `instance` is
 * the source's id for the trigger it belongs to. `user` is whose it is. `data` is what happened, as JSON text.
 */
export type Delivery = { id: string; instance: string; user: string | null; data: string };

export interface Source {
  /** Checks the key with the source and points its deliveries at `hook`. Throws in the owner's words when it is wrong. */
  connect(fields: SourceCreds, hook: string): Promise<SourceConnected>;
  /** Takes the delivery address away again. */
  remove?(creds: SourceCreds): Promise<void>;
  /** Apps that have events, best matches first. With `all`, every app the source signs the owner in to. */
  apps(creds: SourceCreds, search: string, all?: boolean): Promise<SourceApp[]>;
  /** One app, or null when the source has none by that name. */
  app(creds: SourceCreds, app: string): Promise<SourceApp | null>;
  /** What can happen in an app, each with its few settings as fields. */
  events(creds: SourceCreds, app: string): Promise<SourceEvent[]>;
  /** The owner's signed-in account for an app, by the source's id for it. null when there is none. */
  account(creds: SourceCreds, user: string, app: string): Promise<string | null>;
  /** The address the owner opens to sign in to an app. The source sends the browser to `back` afterwards. */
  link(creds: SourceCreds, user: string, app: string, back: string): Promise<string>;
  /** Starts watching. Returns the source's id for it. */
  create(creds: SourceCreds, user: string, account: string, ask: SourceAsk): Promise<string>;
  /** Stops watching. An instance already gone is not an error. */
  drop(creds: SourceCreds, instance: string): Promise<void>;
  /** Active accounts, in the same first-account order as account(). Used to bind background read permissions. */
  accounts(creds: SourceCreds, user: string): Promise<{ app: string; id: string }[]>;
  /** The apps the owner has signed in to, by slug. Names are the source's own slugs: `app` names them. */
  signedIn(creds: SourceCreds, user: string): Promise<string[]>;
  /** What can be done in an app: plan/43-app-actions.md. `query` narrows it, best matches first. */
  actions(creds: SourceCreds, app: string, query: string): Promise<SourceAction[]>;
  /** One action, or null when there is none by that name. */
  action(creds: SourceCreds, action: string): Promise<SourceAction | null>;
  /** Does it, as the owner's signed-in account. A refusal is `ok: false` with the source's words. */
  run(creds: SourceCreds, user: string, account: string, action: string, args: Record<string, unknown>): Promise<SourceRan>;
  /**
   * Reads one call to the delivery address. null means the caller is not the source, or the call is too old: the
   * worker answers 404. "other" is a call from the source that is not an event.
   */
  receive(hooked: Hooked, creds: SourceCreds, now: number): Promise<Delivery | "other" | null>;
}

export class SourceError extends Error {}
