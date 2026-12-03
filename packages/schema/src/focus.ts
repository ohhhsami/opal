// A module's focus: what its tile in the room shows. Not how much is in it, but what wants the user now:
// what to do, what someone asked of them, what is suggested, the actions they take most often, and the few
// figures they move (those are worked out in focus-metrics.ts).
import { z } from "zod";
import { type Collection, fieldOf } from "./collection.ts";
import { iso } from "./dates.ts";
import { CollectionId, FieldId } from "./ids.ts";
import type { Condition, EggRecord, QuerySpec } from "./query.ts";
import { QuerySpec as QuerySpecSchema } from "./query.ts";
import { runQuery } from "./query-eval.ts";

/** One action the user takes often: it adds a record, asking only for `ask` and filling the rest from `data`. */
export const QuickAction = z.strictObject({
  label: z.string().min(1).max(24),
  icon: z.string().max(32).optional(),
  collection: CollectionId,
  /** Values set without asking. "$today" fills a date, "$now" a time, "$here" the place the user is. */
  data: z.record(FieldId, z.unknown()).default({}),
  /** The fields asked for, fewest first. None: the record is added and opened. */
  ask: z.array(FieldId).max(3).default([]),
});
export type QuickAction = z.infer<typeof QuickAction>;

/** One figure the owner moves, such as today's food against its limit. With `max` it is drawn as a bar. */
export const FocusMetric = z.strictObject({
  label: z.string().min(1).max(24),
  /** A query that gives one number: an aggregate, not grouped. */
  value: QuerySpecSchema,
  /** The limit or goal the number is read against. */
  max: z.number().positive().optional(),
  format: z.enum(["number", "money", "percent", "duration"]).optional(),
});
export type FocusMetric = z.infer<typeof FocusMetric>;

export const ModuleFocus = z.strictObject({
  /** Things to actually do: open, due soon. */
  todo: QuerySpecSchema.optional(),
  /** What someone else asked of the user. Waiting proposals from the module's hatchlings join these. */
  asks: QuerySpecSchema.optional(),
  /** Things suggested to do, by a hatchling or a source. */
  ideas: QuerySpecSchema.optional(),
  quick: z.array(QuickAction).max(3).default([]),
  /** The figures that matter most, three at the most. Left out: the meters on the module's overview. None: []. */
  metrics: z.array(FocusMetric).max(3).optional(),
});
export type ModuleFocus = z.infer<typeof ModuleFocus>;

export type Lane = "ask" | "todo" | "idea";
export type FocusItem = { lane: Lane; record: EggRecord; title: string; due?: string; late?: boolean; done?: { field: string; value: unknown } };

const DONE = /^(done|complete(d)?|finished|closed|paid|resolved|archived|cancel(l)?ed|visited|sent|eaten)$/i;

/** How a record of this collection is marked done, if the collection says. */
export function doneMark(collection: Collection): { field: string; value: unknown; not: Condition } | null {
  for (const f of collection.fields) {
    if (f.hidden) continue;
    if (f.type === "checkbox" && /done|complete|finished|paid|visited/i.test(f.name)) return { field: f.id, value: true, not: { field: f.id, isNot: true } };
  }
  for (const f of collection.fields) {
    if (f.hidden || f.type !== "select") continue;
    const done = (f.options ?? []).filter((o) => DONE.test(o.name.trim()));
    if (done.length) return { field: f.id, value: done[0]!.id, not: { field: f.id, ...(done.length === 1 ? { isNot: done[0]!.id } : {}) } as Condition };
  }
  return null;
}

const dueField = (c: Collection) => c.fields.find((f) => !f.hidden && f.type === "date" && /due|deadline|by|date|when|day/i.test(f.name)) ?? c.fields.find((f) => !f.hidden && f.type === "date");

/** For a module with no focus of its own: what it can say from its collections alone. */
export function inferFocus(collections: Collection[]): ModuleFocus {
  const doable = collections.map((c) => ({ c, done: doneMark(c), due: dueField(c) })).find((x) => x.done);
  const todo: QuerySpec | undefined = doable && {
    collection: doable.c.id,
    filter: { all: [doable.done!.not, ...(doable.due ? [{ any: [{ field: doable.due.id, empty: true }, { field: doable.due.id, within: "past" }, { field: doable.due.id, within: "next-7-days" }] }] : [])] },
    sort: doable.due ? [{ field: doable.due.id, dir: "asc" }] : undefined,
  };
  const first = collections[0];
  return { todo, quick: first ? [{ label: first.name, collection: first.id, data: {}, ask: [first.title] }] : [] };
}

export const titleOf = (r: EggRecord, c: Collection) => {
  const v = r.data[c.title];
  return typeof v === "string" && v.trim() ? v.trim() : c.name;
};

/** The focus a tile shows: asks first, then what is late or due, then ideas. Select-done fallback filters in code. */
export function focusItems(focus: ModuleFocus, collections: Record<string, Collection>, records: EggRecord[], now = new Date()): FocusItem[] {
  const today = iso(now);
  const lane = (l: Lane, spec: QuerySpec | undefined): FocusItem[] => {
    const c = spec && collections[spec.collection];
    if (!spec || !c) return [];
    const res = runQuery({ ...spec, limit: spec.limit ?? 50 }, records, { collection: c, now });
    if (res.kind !== "rows") return [];
    const mark = doneMark(c);
    const due = l === "todo" ? dueField(c) : undefined;
    return res.rows
      .filter((r) => !mark || mark.not.isNot !== undefined || !isDone(r, c))
      .map((r) => {
        const d = due ? r.data[due.id] : undefined;
        const day = typeof d === "string" ? d.slice(0, 10) : undefined;
        return { lane: l, record: r, title: titleOf(r, c), due: day, late: !!day && day < today, done: mark ? { field: mark.field, value: mark.value } : undefined };
      });
  };
  const todo = lane("todo", focus.todo).sort((a, b) => (a.due ?? "~") < (b.due ?? "~") ? -1 : (a.due ?? "~") > (b.due ?? "~") ? 1 : 0);
  return [...lane("ask", focus.asks), ...todo, ...lane("idea", focus.ideas)];
}

function isDone(r: EggRecord, c: Collection): boolean {
  for (const f of c.fields) {
    if (f.type !== "select") continue;
    const o = f.options?.find((x) => x.id === r.data[f.id]);
    if (o && DONE.test(o.name.trim())) return true;
  }
  return false;
}

/** Fills a quick action's "$today", "$now" and "$here". `here` is "lat,lng" when the place is known. */
export function quickData(action: QuickAction, collection: Collection, here: string | null, now = new Date()): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [id, v] of Object.entries(action.data)) {
    const f = fieldOf(collection, id);
    if (!f) continue;
    if (v === "$today") out[id] = iso(now);
    else if (v === "$now") out[id] = f.type === "date" ? iso(now) : now.toISOString();
    else if (v === "$here") { if (here) out[id] = f.type === "url" ? `https://maps.apple.com/?ll=${here}` : here; }
    else out[id] = v;
  }
  return out;
}

export const needsPlace = (action: QuickAction) => Object.values(action.data).includes("$here");
