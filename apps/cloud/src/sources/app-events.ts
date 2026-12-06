// Events in apps that start routines (plan/41-app-events.md). This is everything the Hub does for a source: keep
// the owner's key, keep each hatchling's triggers in step with the instances at the source, and pass each delivery
// to the hatchling whose trigger it belongs to. A source adds no way to change the egg: a delivery only starts a
// routine, with what arrived as data.
import type { SourceApp, SourceAppDetail, SourceName, SourceState, SourceWant } from "@egg/schema";
import { OK, type Answer, type Hooked } from "../channels/adapter.ts";
import { errorText } from "../http.ts";
import { byInstance, countDelivery, deliveriesThisMonth, dropSource, dropTrigger, firstDelivery, getSource, putSource, putTrigger, setTrigger, triggersFrom, triggersOf, type TriggerRow } from "../store/sources.ts";
import type { Sql } from "../store/sql.ts";
import type { Sealed } from "../vault-crypto.ts";
import { SourceError, type Source, type SourceCreds } from "./source.ts";

/** What reaches a hatchling's object: which of its triggers, and what happened, as JSON text. */
export type AppEvent = { name: string; data: string };

export type AppEventsDeps = {
  sql: Sql;
  seal(name: string, value: string): Promise<Sealed>;
  open(name: string, sealed: Sealed): Promise<string | null>;
  source(name: SourceName): Source;
  /** Hands an event to the hatchling's own object, which applies the limits and starts the run. */
  fire(hatchling: string, trigger: string, event: AppEvent): Promise<unknown>;
  /** Work that goes on after the source has its answer. Without it the answer waits for the work. */
  background?(work: Promise<void>): void;
  now(): Date;
};

const sealName = (source: SourceName): string => `source:${source}`;
export type Held = { creds: SourceCreds; user: string };

/** Who the owner is to a source: one name per worker, the same each time it connects. Nothing secret in it. */
export async function sourceUser(origin: string): Promise<string> {
  // A copy on the shared worker has its own address under the host (copy.ts), so its own name.
  const { host, pathname } = new URL(origin);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pathname.length > 1 ? host + pathname : host)));
  return `egg-${Array.from(digest.slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export class AppEvents {
  readonly #d: AppEventsDeps;
  constructor(deps: AppEventsDeps) { this.#d = deps; }

  state(source: SourceName): SourceState {
    const row = getSource(this.#d.sql, source);
    return {
      source, connected: !!row, shown: row?.shown ?? null, deliveries: deliveriesThisMonth(this.#d.sql, source, this.#d.now()),
      triggers: triggersFrom(this.#d.sql, source).map((t) => ({ hatchling: t.hatchling, trigger: t.trigger, app: t.app, state: t.state, note: t.note })),
    };
  }

  /** Checks the key with the source, points its deliveries at this worker, and starts every trigger that was waiting. A new key is a new connection. */
  async connect(source: SourceName, fields: SourceCreds, origin: string): Promise<SourceState> {
    await this.remove(source);
    const made = await this.#d.source(source).connect(fields, `${origin}/source/${source}`);
    const held: Held = { creds: made.creds, user: await sourceUser(origin) };
    putSource(this.#d.sql, source, made.shown, await this.#d.seal(sealName(source), JSON.stringify(held)), this.#d.now());
    await this.settle(source);
    return this.state(source);
  }

  /** Stops every trigger at the source and forgets the key. The triggers stay in their routines, waiting for a key. */
  async remove(source: SourceName): Promise<boolean> {
    const held = await this.held(source);
    if (held) {
      const src = this.#d.source(source);
      for (const row of triggersFrom(this.#d.sql, source)) if (row.instance) await src.drop(held.creds, row.instance).catch(() => undefined);
      await src.remove?.(held.creds).catch(() => undefined);
    }
    for (const row of triggersFrom(this.#d.sql, source)) setTrigger(this.#d.sql, row, null, "no-source");
    return dropSource(this.#d.sql, source);
  }

  async apps(source: SourceName, search: string, all = false): Promise<SourceApp[]> {
    return this.#d.source(source).apps((await this.#need(source)).creds, search.trim().slice(0, 60), all);
  }

  /** An app's events, and whether the owner has signed in to it. Finding it signed in starts what waited for that. */
  async app(source: SourceName, app: string): Promise<SourceAppDetail> {
    const held = await this.#need(source);
    const src = this.#d.source(source);
    const [info, events, account] = await Promise.all([src.app(held.creds, app), src.events(held.creds, app), src.account(held.creds, held.user, app)]);
    if (!info) throw new SourceError("No such app");
    if (account) await this.settle(source, app, account);
    return { ...info, connected: !!account, events };
  }

  /** Where the owner signs in to an app. `back` is where the source sends the browser afterwards. */
  async link(source: SourceName, app: string, back: string): Promise<string> {
    const held = await this.#need(source);
    return this.#d.source(source).link(held.creds, held.user, app, back);
  }

  /** The browser came back from a sign-in. True when the app is now signed in to; what waited for it starts. */
  async back(source: SourceName, app: string): Promise<boolean> {
    const held = await this.held(source);
    const account = held ? await this.#d.source(source).account(held.creds, held.user, app).catch(() => null) : null;
    if (account) await this.settle(source, app, account);
    return !!account;
  }

  /**
   * A hatchling's file as it is now. Triggers it no longer has, or has differently, are removed at their source;
   * new ones are made there; ones that could not be made before are tried again. An empty list removes them all.
   */
  async sync(hatchling: string, wants: SourceWant[]): Promise<void> {
    const { sql } = this.#d;
    for (const row of triggersOf(sql, hatchling)) {
      const want = wants.find((w) => w.trigger === row.trigger);
      if (!want || !same(row, want)) await this.#leave(row);
    }
    const kept = triggersOf(sql, hatchling);
    const accounts = new Map<string, string | null>();
    for (const want of wants) {
      let row = kept.find((r) => r.trigger === want.trigger);
      if (!row) {
        row = { hatchling, trigger: want.trigger, source: want.source, app: want.app, event: want.event, name: want.name, settings: JSON.stringify(want.settings), instance: null, state: "no-source", note: null, at: "" };
        putTrigger(sql, row, this.#d.now());
      } else if (row.name !== want.name) putTrigger(sql, { ...row, name: want.name }, this.#d.now());
      if (row.state !== "on") await this.#make(row, accounts);
    }
  }

  /** Tries again every trigger that is not being watched for: all of a source's, or those of one app. */
  async settle(source: SourceName, app?: string, account?: string): Promise<void> {
    const accounts = new Map<string, string | null>(app && account ? [[`${source}/${app}`, account]] : []);
    for (const row of triggersFrom(this.#d.sql, source)) if (row.state !== "on" && (!app || row.app === app)) await this.#make(row, accounts);
  }

  /** The source's call. null means the caller is not the source: the worker answers 404. */
  async hook(source: SourceName, hooked: Hooked): Promise<Answer | null> {
    const held = await this.held(source);
    if (!held) return null;
    const src = this.#d.source(source);
    const now = this.#d.now();
    const got = await src.receive(hooked, held.creds, now.getTime());
    if (!got) return null;
    if (got === "other" || !firstDelivery(this.#d.sql, source, got.id, now)) return OK;
    countDelivery(this.#d.sql, source, now);
    const row = byInstance(this.#d.sql, source, got.instance);
    // An instance nobody here waits for, made for this worker's owner, is one that should have been removed.
    const work: Promise<unknown> = row ? this.#d.fire(row.hatchling, row.trigger, { name: row.name, data: got.data })
      : got.user === held.user ? src.drop(held.creds, got.instance) : Promise.resolve();
    const quiet = work.then(() => undefined, () => undefined);
    if (this.#d.background) this.#d.background(quiet);
    else await quiet;
    return OK;
  }

  async #make(row: TriggerRow, accounts: Map<string, string | null>): Promise<void> {
    const { sql } = this.#d;
    const held = await this.held(row.source);
    if (!held) return setTrigger(sql, row, null, "no-source");
    const src = this.#d.source(row.source);
    try {
      const key = `${row.source}/${row.app}`;
      if (!accounts.has(key)) accounts.set(key, await src.account(held.creds, held.user, row.app));
      const account = accounts.get(key);
      if (!account) return setTrigger(sql, row, null, "no-account");
      const instance = await src.create(held.creds, held.user, account, { app: row.app, event: row.event, settings: JSON.parse(row.settings) });
      setTrigger(sql, row, instance, "on");
    } catch (cause) {
      setTrigger(sql, row, null, "error", errorText(cause));
    }
  }

  async #leave(row: TriggerRow): Promise<void> {
    const held = row.instance ? await this.held(row.source) : null;
    if (held) await this.#d.source(row.source).drop(held.creds, row.instance!).catch(() => undefined);
    dropTrigger(this.#d.sql, row);
  }

  /** The owner's key and who they are to the source, opened. For the Hub only: plan/43-app-actions.md uses it too. */
  async held(source: SourceName): Promise<Held | null> {
    const row = getSource(this.#d.sql, source);
    const text = row ? await this.#d.open(sealName(source), { iv: row.iv, ct: row.ct }) : null;
    try { return text ? (JSON.parse(text) as Held) : null; } catch { return null; }
  }

  async #need(source: SourceName): Promise<Held> {
    const held = await this.held(source);
    if (!held) throw new SourceError("Add the key first");
    return held;
  }
}

const same = (row: TriggerRow, want: SourceWant): boolean =>
  row.source === want.source && row.app === want.app && row.event === want.event && row.settings === JSON.stringify(want.settings);
