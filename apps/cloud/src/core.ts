// What the parts of a hatchling's object share. The object builds one of these and hands it around.
import type { ChannelName, ActivityEntry, Hatchling, CloudAgent, CloudAccess } from "@egg/schema";
import type { Machine } from "./machine/machine.ts";
import type { Appended, NewItem } from "./store/inbox.ts";
import type { Run } from "./store/runs.ts";
import type { Sql } from "./store/sql.ts";

/** `agent` is the agent chosen in Egg's settings, or null when none was. `model` is that provider's model, or empty for its own default. */
/** `budget` is true only when the owner turned Budget on in Settings. */
export type Identity = { hatchling: Hatchling; egg: string; model: string; tz: string; agent?: CloudAgent | null; access?: CloudAccess; budget?: boolean };

export type Core = {
  /** The helper's id, as the Mac knows it. */
  id: string;
  /** Its object's whole name: the same as `id` for the owner, `<copy>-<id>` for a copy (whose.ts). Files in R2 are kept under it. */
  object: string;
  /** The hub it belongs to: the owner's, or its copy's. */
  hub(): DurableObjectStub<import("./hub.ts").Hub>;
  env: Env;
  sql: Sql;
  machine: Machine;
  /** Throws for an object that was never provisioned. */
  identity(): Identity;
  log(kind: ActivityEntry["kind"], text: string, run?: string | null): void;
  /** Appends to the inbox and nudges the local half. */
  append(item: NewItem): Appended;
  /** Runs a named callback of the object later. Asking twice does not queue it twice. */
  after(seconds: number, callback: "tickRun" | "housekeep"): Promise<void>;
  /** Work that outlives the request. The object is kept in memory until it settles. */
  background(work: () => Promise<void>): void;
  /** Someone has the screen or a terminal open. */
  watched(): boolean;
  /** Sends a line to the owner's paired chat. False when there is none. `reply` is the answer to their message: said, when they spoke. */
  say(text: string, reply?: boolean, channel?: ChannelName, request?: string, operation?: string): Promise<boolean>;
  /** A run is over and saved. */
  ended(run: Run): Promise<void>;
};

/** A note from the object itself: a stopped run, a spent budget. It needs no sources. */
export function systemFinding(run: string, key: string, title: string, text: string, why: string): NewItem {
  return { key, run, baseCommit: null, kind: "finding", risk: "auto", payload: { title, card: { kind: "note", content: { title, text } } }, why, sources: [] };
}
