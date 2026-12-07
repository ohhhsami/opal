// Pages are A2UI 1.0 component lists with Egg's page metadata and named queries. Views are Egg's own format.
import { CHART_KINDS } from "./charts.ts";
import { z } from "zod";
import { CollectionId, FieldId, PageId, ViewId } from "./ids.ts";
import { Filter, QuerySpec, Sort } from "./query.ts";
import { ModuleFocus } from "./focus.ts";

export const EGG_CATALOG_ID = "https://egg.app/catalogs/egg/v1/catalog.json";
export const A2UI_VERSION = "1.0";

/** A2UI data binding: a JSON Pointer into the surface's data model. */
export const PathBinding = z.strictObject({ "@path": z.string().min(1) });
export type PathBinding = z.infer<typeof PathBinding>;
export const isBinding = (v: unknown): v is PathBinding => !!v && typeof v === "object" && "@path" in (v as object);

/** One A2UI component. Type-specific props sit at the top level and are checked against the catalogue. */
export const Component = z.looseObject({
  id: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/).max(48),
  component: z.string().regex(/^[A-Z][A-Za-z0-9]*$/),
  "@metadata": z.strictObject({ extensions: z.strictObject({ why: z.string().max(200).optional() }) }).optional(),
});
export type Component = z.infer<typeof Component> & Record<string, unknown>;

export const whyOf = (c: Component): string | undefined => c["@metadata"]?.extensions.why;

export const PAGE_KINDS = ["page", "home", "sheet", "deck", "folder", "record"] as const;

export const Page = z.strictObject({
  id: PageId,
  title: z.string().min(1).max(40),
  icon: z.string().max(32).optional(),
  parent: PageId.nullable().optional(),
  order: z.string().regex(/^[a-z0-9]+$/).default("m"),
  kind: z.enum(PAGE_KINDS).default("page"),
  module: z.string().max(40).optional(),
  /** For kind "record": the collection whose records open with this page. */
  collection: CollectionId.optional(),
  data: z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9]*$/), QuerySpec).default({}),
  components: z.array(Component).min(1),
  /** One line on what the page is for. Never drawn; it is the page's line on the egg map. */
  why: z.string().max(200).optional(),
});
export type Page = z.infer<typeof Page>;

export const LAYOUTS = ["table", "list", "cards", "gallery", "board", "calendar", "timeline", "chart"] as const;
export type Layout = (typeof LAYOUTS)[number];

export const View = z.strictObject({
  id: ViewId,
  name: z.string().max(40).optional(),
  collection: CollectionId,
  layout: z.enum(LAYOUTS).default("table"),
  fields: z.array(FieldId).default([]),
  filter: Filter.nullable().optional(),
  sort: z.array(Sort).optional(),
  summary: z.record(FieldId, z.enum(["count", "sum", "avg", "min", "max"])).optional(),
  layouts: z.strictObject({
    board: z.strictObject({ groupBy: FieldId }).optional(),
    calendar: z.strictObject({ date: FieldId, span: z.enum(["month", "week"]).optional() }).optional(),
    cards: z.strictObject({ title: FieldId.optional(), cover: FieldId.nullable().optional() }).optional(),
    gallery: z.strictObject({ cover: FieldId.nullable().optional() }).optional(),
    timeline: z.strictObject({ start: FieldId, end: FieldId.optional() }).optional(),
    chart: z.strictObject({
      kind: z.enum(CHART_KINDS).default("bar"),
      target: z.number().nonnegative().optional(),
      groupBy: FieldId,
      fn: z.enum(["count", "sum", "avg", "min", "max"]).default("count"),
      measure: FieldId.optional(),
    }).optional(),
  }).default({}),
});
export type View = z.infer<typeof View>;

/** The query a view runs. */
export function viewQuery(view: View, search?: string): QuerySpec {
  return { collection: view.collection, filter: view.filter ?? null, sort: view.sort, search: search || undefined };
}

export const Recipe = z.strictObject({
  id: z.string().regex(/^rec_[a-z0-9_]+$/),
  name: z.string().max(40),
  why: z.string().max(200).optional(),
  open: z.array(z.string()).default([]),
  components: z.array(Component).min(1),
});
export type Recipe = z.infer<typeof Recipe>;

/** A module tile's colours. Left unset, modules take them in turn, in this order. */
export const MODULE_COLOURS = ["blue", "orange", "green", "pink", "violet", "amber", "teal", "red"] as const;
export type ModuleColour = (typeof MODULE_COLOURS)[number];

export const EggFile = z.strictObject({
  name: z.string().min(1).max(40),
  format: z.literal(1),
  catalog: z.literal(EGG_CATALOG_ID).default(EGG_CATALOG_ID),
  theme: z.strictObject({
    accent: z.enum(["blue", "violet", "green", "amber", "red", "ink"]).default("blue"),
    mode: z.enum(["light", "dark", "auto", "time"]).default("time"),
    density: z.enum(["cosy", "compact"]).default("cosy"),
    type: z.enum(["sans", "serif", "mono"]).default("sans"),
  }).default({ accent: "blue", mode: "time", density: "cosy", type: "sans" }),
  modules: z.array(z.strictObject({ id: z.string().regex(/^[a-z][a-z0-9_]*$/), name: z.string().max(40), icon: z.string().max(32).optional(), color: z.enum(MODULE_COLOURS).optional(), why: z.string().max(200).optional(), focus: ModuleFocus.optional() })).default([]),
});
export type EggFile = z.infer<typeof EggFile>;
