// JSON Schema pieces for the drawer's tools, in the strict subset:
// every property required, optional ones nullable, no extra properties, no length keywords.
import { CARD_TONES, CHART_KINDS, DATE_WINDOWS } from "@egg/schema";

export type Json = Record<string, unknown>;

export const str = (description: string): Json => ({ type: "string", description });
export const optStr = (description: string): Json => ({ type: ["string", "null"], description });
export const pick = (values: readonly string[], description: string): Json => ({ type: "string", enum: [...values], description });
export const optPick = (values: readonly string[], description: string): Json => ({ type: ["string", "null"], enum: [...values, null], description });
export const list = (items: Json, description: string): Json => ({ type: "array", items, description });
export const optList = (items: Json, description: string): Json => ({ type: ["array", "null"], items, description });
export const obj = (properties: Record<string, Json>, description?: string): Json => ({
  type: "object",
  ...(description ? { description } : {}),
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
export const opt = (schema: Json): Json => ({ anyOf: [schema, { type: "null" }] });

export const DRAWER_CARD_KINDS = ["note", "table", "chart", "diagram", "image", "view", "embed"] as const;
export type DrawerCardKind = (typeof DRAWER_CARD_KINDS)[number];
export const SIDES = ["right", "left", "below", "above"] as const;
export const QUERY_OPS = ["is", "isNot", "contains", "gt", "gte", "lt", "lte", "within", "empty"] as const;
/** Layouts a card can build without extra settings. Others need a saved view. */
export const CARD_LAYOUTS = ["table", "list", "cards", "gallery"] as const;

const scalar: Json = { type: ["string", "number", "boolean", "null"], description: "The value to compare with." };

/** A query, flattened: conditions are all required to hold. */
export const QUERY = obj(
  {
    collection: str("Collection id, like c_orders."),
    where: optList(
      obj({
        field: str("Field id, like f_status."),
        op: pick(QUERY_OPS, `within takes one of: ${DATE_WINDOWS.join(", ")}. empty takes true or false.`),
        value: scalar,
      }),
      "Conditions. All must hold.",
    ),
    sort: optList(obj({ field: str("Field id."), dir: pick(["asc", "desc"], "Direction.") }), "Sort order."),
    group: optStr("Field id to group by."),
    aggregate: opt(obj({ fn: pick(["count", "sum", "avg", "min", "max"], "Function."), field: optStr("Field id. Null for count.") }, "One number, or one per group.")),
    search: optStr("Free text to match."),
    limit: { type: ["integer", "null"], description: "Most rows to return." },
  },
  "What to read from the workspace. The page fetches the rows.",
);

/** Card content, flattened. Set what the kind needs and leave the rest null. */
export const CONTENT = obj(
  {
    title: optStr("A few words. At most 60 characters."),
    text: optStr("note: one or two short sentences, at most 220 characters. Never paragraphs. Several things to say go in items."),
    items: optList(
      obj({
        icon: optStr("An icon name that fits the point: check-circle, target, heart, activity, dumbbell, utensils, coffee, leaf, clock, calendar, flag, star, lightbulb, list-checks, book, wallet, users, home, bell, shield, rocket, trophy, tag, pill, sun, moon."),
        tone: optPick(CARD_TONES, "What the point means: green good or done, amber needs attention, red a problem, blue information, violet an idea."),
        label: str("The point, in a few words."),
        text: optStr("At most one short line more."),
      }),
      "note: up to 8 points, each read at a glance. Use these instead of sentences in a row.",
    ),
    query: opt(QUERY),
    fields: optList({ type: "string" }, "table and view: field ids to show."),
    columns: optList({ type: "string" }, "table and chart: column names, only for facts that are not in the workspace. At most 8."),
    rows: optList({ type: "array", items: { type: ["string", "number", "null"] } }, "Rows for those columns. At most 40."),
    chart: optPick(CHART_KINDS, "Chart type. For spending use flow by category, calendar-heatmap by ISO date, or running-total by date."),
    target: { type: ["number", "null"], description: "Optional known budget for a running-total chart, in the measured units." },
    mermaid: optStr("diagram: Mermaid source."),
    url: optStr("image: the image address."),
    view: optStr("view: a saved view id, like v_open_orders. Null builds a view from query, fields and layout."),
    layout: optPick(CARD_LAYOUTS, "view: the layout when built from a query."),
    html: optStr("embed: self-contained HTML. Last resort."),
    sources: optList({ type: "string" }, "Source URLs to show as references under the card. Add useful content to the card too; do not make a title-and-link-only card."),
  },
  "The card's content.",
);
