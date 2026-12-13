// Events in apps as a source of triggers (plan/41-app-events.md): what the app, the daemon and the worker say to
// each other about a source. A source is a provider that watches apps for the owner; Composio is the first.
import { z } from "zod";
import type { SourceName, TriggerSettings } from "./hatchling.ts";
import type { AppTrigger } from "./routine.ts";

type SourceInfo = { name: string; setup: string; fields: { key: string; label: string; pattern: RegExp; secret?: boolean }[] };
/** What the owner types once, in Settings. `setup` is where they get it. */
export const SOURCE_INFO: Record<SourceName, SourceInfo> = {
  composio: { name: "Composio", setup: "https://dashboard.composio.dev/~/project/settings/api-keys", fields: [{ key: "key", label: "API key", pattern: /^[\w.-]{12,200}$/, secret: true }] },
};

/** Trims what was typed, drops what the source does not ask for, and says in the owner's words what is wrong. */
export function sourceFieldsError(source: SourceName, fields: Record<string, string>): string | null {
  for (const key of Object.keys(fields)) if (!SOURCE_INFO[source].fields.some((f) => f.key === key)) delete fields[key];
  for (const field of SOURCE_INFO[source].fields) {
    const value = (fields[field.key] ?? "").trim();
    if (!value) return `${field.label} is missing`;
    if (!field.pattern.test(value)) return `${field.label} does not look right`;
    fields[field.key] = value;
  }
  return null;
}

export const SourcePut = z.strictObject({ fields: z.record(z.string().max(40), z.string().max(400)) });

/**
 * Where a trigger stands at its source. "on": the source watches for it. "no-source": no key yet. "no-account":
 * the owner has not signed in to that app. "error": the source refused it, and `note` holds its words.
 */
export const SOURCE_TRIGGER_STATES = ["on", "no-source", "no-account", "error"] as const;
export type SourceTriggerState = (typeof SOURCE_TRIGGER_STATES)[number];
export type SourceTrigger = { hatchling: string; trigger: string; app: string; state: SourceTriggerState; note: string | null };

/** One source as Settings shows it. `deliveries` is this month's. `triggers` is every trigger kept there, on or not. */
export type SourceState = { source: SourceName; connected: boolean; shown: string | null; deliveries: number; triggers: SourceTrigger[] };

export type SourceApp = { app: string; name: string; logo: string | null; stamp?: string };
/** One setting of an event, as a field. A "choice" has `options`. `value` is what it holds when left alone. */
export type SourceField = { key: string; label: string; type: "text" | "number" | "toggle" | "choice"; options?: string[]; required: boolean; value?: string | number | boolean };
export type SourceEvent = { event: string; name: string; fields: SourceField[] };
/** An app up close: what can happen in it, and whether the owner has signed in to it. */
export type SourceAppDetail = SourceApp & { connected: boolean; events: SourceEvent[] };

/** What a hatchling's file says it waits for, as its object tells the Hub. */
export type SourceWant = { trigger: string; source: SourceName; app: string; event: string; name: string; settings: TriggerSettings };
export const wantOf = (t: AppTrigger): SourceWant => ({ trigger: t.id, source: t.source, app: t.app, event: t.event, name: t.name, settings: Object.fromEntries(Object.entries(t.settings ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))) });

/** Fits what was filled in to an event's fields: only its keys, each as its type. Throws in the owner's words. */
export function fitSettings(fields: SourceField[], given: Record<string, unknown> | undefined): TriggerSettings {
  const out: TriggerSettings = {};
  for (const f of fields) {
    const raw = given?.[f.key];
    const empty = raw === undefined || raw === null || raw === "";
    if (empty) {
      if (f.required && f.value === undefined) throw new Error(`${f.label} is missing`);
      continue;
    }
    if (f.type === "number") {
      const n = Number(raw);
      if (!Number.isFinite(n)) throw new Error(`${f.label} is a number`);
      out[f.key] = n;
    } else if (f.type === "toggle") out[f.key] = raw === true || raw === "true";
    else {
      const text = String(raw).trim().slice(0, 400);
      if (f.type === "choice" && f.options && !f.options.includes(text)) throw new Error(`${f.label}: ${f.options.join(", ")}`);
      out[f.key] = text;
    }
  }
  return out;
}

// Acting in an app the owner signed in to (plan/43-app-actions.md). The same sign-in as for events.

/** One argument of an action. `about` is the source's own words for it, cut short. */
export type SourceArg = { key: string; type: string; required: boolean; about: string };
/**
 * One thing a hatchling can do in an app. `reads` is true only when the source marks it as reading and nothing
 * else: everything else changes something and is asked for each time.
 */
export type SourceAction = { action: string; app: string; appName: string; name: string; does: string; args: SourceArg[]; reads: boolean };
/** What an action gave back, as JSON text, or what went wrong in the source's words. */
export type SourceRan = { ok: boolean; data: string };
