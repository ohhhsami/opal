// Turns the drawer's flattened tool arguments into the shared card shapes.
import { Card, CardContent, cardProblem, QuerySpec, shortId, type CardKind } from "@egg/schema";
import { DRAWER_CARD_KINDS, SIDES } from "./tool-schema.ts";

export type CardDraft = Omit<Card, "id">;
type Rec = Record<string, unknown>;

const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const has = (v: unknown): boolean => v !== null && v !== undefined && v !== "";

function fail(error: { issues: { path: PropertyKey[]; message: string }[] }): never {
  const issue = error.issues[0];
  throw new Error(issue ? `${issue.path.join(".") || "content"}: ${issue.message}` : "invalid card");
}

/** Flattened query arguments to a query spec. Undefined when there is none. */
export function toQuery(raw: unknown): QuerySpec | undefined {
  if (!has(raw)) return undefined;
  const q = rec(raw);
  const where = Array.isArray(q.where) ? q.where.map(rec) : [];
  const aggregate = has(q.aggregate) ? rec(q.aggregate) : null;
  const out: Rec = { collection: q.collection };
  if (where.length) out.filter = { all: where.map((w) => ({ field: w.field, [String(w.op)]: w.value })) };
  if (Array.isArray(q.sort) && q.sort.length) out.sort = q.sort;
  if (has(q.group)) out.group = q.group;
  if (aggregate) out.aggregate = has(aggregate.field) ? { fn: aggregate.fn, field: aggregate.field } : { fn: aggregate.fn };
  if (has(q.search)) out.search = q.search;
  if (has(q.limit)) out.limit = q.limit;
  const parsed = QuerySpec.safeParse(out);
  return parsed.success ? parsed.data : fail(parsed.error);
}

const PLAIN = ["title", "text", "fields", "columns", "rows", "chart", "target", "mermaid", "url", "html", "sources"] as const;

/** Flattened content arguments to card content. Nulls are dropped. */
export function toContent(raw: unknown, kind?: CardKind): CardContent {
  const c = rec(raw);
  const out: Rec = {};
  for (const key of PLAIN) if (has(c[key])) out[key] = c[key];
  // Points arrive with nulls for what was left out. Those are dropped, not stored.
  if (Array.isArray(c.items) && c.items.length) out.items = c.items.map((item) => Object.fromEntries(Object.entries(rec(item)).filter(([, v]) => has(v))));
  const query = toQuery(c.query);
  if (query) out.query = query;
  if (has(c.view)) out.view = c.view;
  else if (kind === "view" && query) {
    out.view = { id: `v_card_${shortId()}`, collection: query.collection, layout: has(c.layout) ? c.layout : "table", fields: out.fields ?? [], filter: query.filter ?? null, sort: query.sort };
    delete out.query;
    delete out.fields;
  }
  const parsed = CardContent.safeParse(out);
  return parsed.success ? parsed.data : fail(parsed.error);
}

const NEEDS: Record<(typeof DRAWER_CARD_KINDS)[number], (c: CardContent) => boolean> = {
  note: (c) => !!c.text || !!c.items?.length,
  table: (c) => !!c.query || !!(c.columns && c.rows),
  chart: (c) => !!c.query || !!(c.columns && c.rows),
  diagram: (c) => !!c.mermaid,
  image: (c) => !!c.url,
  view: (c) => !!c.view,
  embed: (c) => !!c.html,
};
const NEED_TEXT: Record<(typeof DRAWER_CARD_KINDS)[number], string> = {
  note: "text or items",
  table: "a query, or columns and rows",
  chart: "a query, or columns and rows",
  diagram: "mermaid",
  image: "url",
  view: "a view id, or a query",
  embed: "html",
};

/** `add_card` arguments to a card without an id. Throws a short message the drawer can act on. */
export function toCard(args: unknown): CardDraft {
  const a = rec(args);
  const kind = DRAWER_CARD_KINDS.find((k) => k === a.kind);
  if (!kind) throw new Error(`kind must be one of ${DRAWER_CARD_KINDS.join(", ")}`);
  const content = toContent(a.content, kind);
  if (!NEEDS[kind](content)) throw new Error(`a ${kind} card needs ${NEED_TEXT[kind]}`);
  // A wall of text, or emoji, goes back to be done properly.
  const problem = cardProblem(kind, content);
  if (problem) throw new Error(problem);
  const draft: CardDraft = { kind, content };
  if (typeof a.topic === "string" && a.topic.trim()) draft.topic = a.topic.trim().slice(0, 40);
  if (typeof a.next_to === "string" && a.next_to) {
    draft.nextTo = a.next_to;
    const side = SIDES.find((s) => s === a.side);
    if (side) draft.side = side;
  }
  const parsed = Card.omit({ id: true }).safeParse(draft);
  return parsed.success ? parsed.data : fail(parsed.error);
}
