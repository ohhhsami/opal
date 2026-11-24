// Prop helpers. Each returns a zod schema plus metadata the checker and the catalogue read.
// Every visual choice is a fixed list. Every text has a word budget. Data arrives by binding.
import { z } from "zod";
import { DATE_WINDOWS } from "@egg/schema";

export type PropMeta =
  | { kind: "text"; maxWords: number; role: "label" | "heading" | "button" | "body" | "placeholder" | "empty"; rich?: boolean }
  | { kind: "bound"; type: "number" | "string" | "boolean" | "any" | "rows" | "groups" | "record" }
  | { kind: "oneOf"; options: readonly string[] }
  | { kind: "bool" } | { kind: "number"; min?: number; max?: number }
  | { kind: "collection" } | { kind: "view" } | { kind: "page" } | { kind: "hatchling" } | { kind: "icon" }
  | { kind: "field"; many?: boolean; types?: readonly string[] }
  | { kind: "children" } | { kind: "child" }
  | { kind: "action" }
  | { kind: "items"; shape: Record<string, Prop>; max?: number }
  | { kind: "raw"; note: string };

export type Prop = { schema: z.ZodType; meta: PropMeta; isOptional: boolean; optional(): Prop };

function prop(schema: z.ZodType, meta: PropMeta, isOptional = false): Prop {
  return { schema, meta, isOptional, optional: () => prop(schema.optional(), meta, true) };
}

const BUDGET = { label: 3, heading: 6, button: 2, empty: 8, placeholder: 4, body: 20 } as const;

/** Text with a word budget. Roles carry the default budgets from the anti-slop rules. */
export const text = (o: { maxWords?: number; role?: keyof typeof BUDGET; rich?: boolean } = {}): Prop => {
  const role = o.role ?? "label";
  const maxWords = o.maxWords ?? BUDGET[role];
  // The character cap follows the word budget, so a long read can be long.
  return prop(z.string().max(Math.max(400, maxWords * 12)), { kind: "text", role, maxWords, rich: o.rich });
};

const binding = z.strictObject({ "@path": z.string().regex(/^\/[A-Za-z0-9_\/~-]*$/, "a JSON Pointer such as /data/open") });
/** A value bound to a path in the data model. Never inlined. */
export const bound = (type: Extract<PropMeta, { kind: "bound" }>["type"]): Prop => prop(binding, { kind: "bound", type });

export const oneOf = <T extends readonly [string, ...string[]]>(options: T): Prop => prop(z.enum(options), { kind: "oneOf", options });
export const bool = (): Prop => prop(z.boolean(), { kind: "bool" });
export const number = (o: { min?: number; max?: number } = {}): Prop =>
  prop(z.number().min(o.min ?? -1e9).max(o.max ?? 1e9), { kind: "number", ...o });

export const collectionRef = (): Prop => prop(z.string().regex(/^c_[a-z0-9_]+$/), { kind: "collection" });
export const viewRef = (): Prop => prop(z.string().regex(/^v_[a-z0-9_]+$/), { kind: "view" });
export const pageRef = (): Prop => prop(z.string().regex(/^p_[a-z0-9_]+$/), { kind: "page" });
export const hatchlingRef = (): Prop => prop(z.string().regex(/^h_[a-z0-9_]+$/), { kind: "hatchling" });
export const fieldRef = (o: { types?: readonly string[] } = {}): Prop => prop(z.string().regex(/^f_[a-z0-9_]+$/), { kind: "field", types: o.types });
export const fieldRefs = (o: { max?: number } = {}): Prop => prop(z.array(z.string().regex(/^f_[a-z0-9_]+$/)).min(1).max(o.max ?? 12), { kind: "field", many: true });

const childId = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/);
export const children = (o: { max?: number } = {}): Prop => prop(z.array(childId).max(o.max ?? 24), { kind: "children" });
export const child = (): Prop => prop(childId, { kind: "child" });

/** Rows of a small fixed shape, e.g. the tabs of a Tabs block. The shape is shown to hatchlings. */
export const items = (shape: Record<string, Prop>, o: { min?: number; max?: number } = {}): Prop =>
  prop(z.array(z.strictObject(Object.fromEntries(Object.entries(shape).map(([k, p]) => [k, p.schema])))).min(o.min ?? 1).max(o.max ?? 12), { kind: "items", shape, max: o.max });

export const raw = (schema: z.ZodType, note: string): Prop => prop(schema, { kind: "raw", note });

export const dateWindow = (): Prop => oneOf(DATE_WINDOWS as unknown as [string, ...string[]]);
