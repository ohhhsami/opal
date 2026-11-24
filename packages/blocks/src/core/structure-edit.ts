// Structural edits by the user: each is a patch to the flat component list, by id.
import { blockOf } from "../defs/index.ts";
import { type Collection, type Component, type Page, type QuerySpec, serialise, shortId, slug, type View } from "@egg/schema";

/** Ids a component names as children, in every form a block declares them. */
export function childIds(c: Component): string[] {
  const block = blockOf(c.component);
  const out: string[] = [];
  for (const [key, prop] of Object.entries(block?.props ?? {})) {
    const v = c[key];
    if (v === undefined) continue;
    if (prop.meta.kind === "children") out.push(...(v as string[]));
    else if (prop.meta.kind === "child") out.push(v as string);
    else if (prop.meta.kind === "items") for (const [k, p] of Object.entries(prop.meta.shape)) if (p.meta.kind === "child") for (const item of v as Record<string, string>[]) out.push(item[k]!);
  }
  return out;
}

export const parentOf = (list: Component[], id: string) => list.find((c) => Array.isArray(c.children) && (c.children as string[]).includes(id));

const withChildren = (list: Component[], parentId: string, fn: (children: string[]) => string[]) =>
  list.map((c) => (c.id === parentId ? { ...c, children: fn(c.children as string[]) } : c));

export function move(list: Component[], id: string, by: -1 | 1): Component[] {
  const parent = parentOf(list, id);
  if (!parent) return list;
  return withChildren(list, parent.id, (ch) => { const i = ch.indexOf(id), j = i + by; if (j < 0 || j >= ch.length) return ch; const next = [...ch]; [next[i], next[j]] = [next[j]!, next[i]!]; return next; });
}

/** Moves a block to sit before another, possibly under a different parent. */
export function moveBefore(list: Component[], id: string, beforeId: string): Component[] {
  const from = parentOf(list, id), to = parentOf(list, beforeId);
  if (!from || !to || id === beforeId) return list;
  const removed = withChildren(list, from.id, (ch) => ch.filter((x) => x !== id));
  return withChildren(removed, to.id, (ch) => { const next = ch.filter((x) => x !== id); next.splice(next.indexOf(beforeId), 0, id); return next; });
}

function descendants(list: Component[], id: string): string[] {
  const c = list.find((x) => x.id === id);
  return c ? [id, ...childIds(c).flatMap((ch) => descendants(list, ch))] : [];
}

export function remove(list: Component[], id: string): Component[] {
  const gone = new Set(descendants(list, id));
  const parent = parentOf(list, id);
  const kept = list.filter((c) => !gone.has(c.id));
  return parent ? withChildren(kept, parent.id, (ch) => ch.filter((x) => x !== id)) : kept;
}

export function insertAfter(list: Component[], afterId: string, added: Component[]): Component[] {
  const parent = parentOf(list, afterId) ?? (afterId === "root" ? list.find((c) => c.id === "root") : undefined);
  if (!parent || !added.length) return list;
  const next = withChildren(list, parent.id, (ch) => { const out = [...ch]; out.splice(afterId === parent.id ? out.length : out.indexOf(afterId) + 1, 0, added[0]!.id); return out; });
  return [...next, ...added];
}

export function duplicate(list: Component[], id: string): Component[] {
  const ids = descendants(list, id);
  const rename = new Map(ids.map((x) => [x, `${x.replace(/_[a-z0-9]{4}$/, "")}_${shortId(4)}`]));
  const copies = ids.map((x) => JSON.parse(JSON.stringify(list.find((c) => c.id === x)), (_k, v) => (typeof v === "string" && rename.has(v) ? rename.get(v) : v)) as Component);
  return insertAfter(list, id, copies);
}

export type Insertable = { id: string; label: string; family: string; make: () => { components: Component[]; files?: { path: string; content: string }[]; data?: Page["data"] } };

const one = (component: string, props: Record<string, unknown> = {}) => () => ({ components: [{ id: `${component.toLowerCase()}_${shortId(4)}`, component, ...props } as Component] });

/** What the insert menu offers: blocks that need nothing, and blocks made from a collection the egg already has. */
export function insertables(collections: Collection[], views: View[]): Insertable[] {
  const basic: Insertable[] = [
    { id: "heading", label: "Heading", family: "Text", make: one("Heading", { text: "Heading", level: "2" }) },
    { id: "text", label: "Text", family: "Text", make: one("Text", { text: "" }) },
    { id: "todo", label: "To-do list", family: "Text", make: one("Todo", { items: [{ text: "" }] }) },
    { id: "list", label: "Bulleted list", family: "Text", make: one("BulletList", { items: [{ text: "" }] }) },
    { id: "quote", label: "Quote", family: "Text", make: one("Quote", { text: "" }) },
    { id: "callout", label: "Callout", family: "Text", make: one("Callout", { text: "" }) },
    { id: "code", label: "Code", family: "Text", make: one("Code", { code: "" }) },
    { id: "divider", label: "Divider", family: "Text", make: one("Divider") },
    { id: "sheet", label: "Sheet", family: "Sheet", make: one("Sheet", { columns: 4, rows: 6, cells: {}, size: "small" }) },
    { id: "diagram", label: "Diagram", family: "Media", make: one("Diagram", { mermaid: "graph TD\n  A --> B", size: "small" }) },
    { id: "ask", label: "Ask the hatchling", family: "Hatchling", make: one("Ask") },
    { id: "proposals", label: "Proposals", family: "Hatchling", make: one("ProposalCard") },
    { id: "activity", label: "Activity", family: "Hatchling", make: one("ActivityLine") },
    { id: "columns", label: "Columns", family: "Layout", make: () => { const a = `text_${shortId(4)}`, b = `text_${shortId(4)}`; return { components: [{ id: `columns_${shortId(4)}`, component: "Columns", children: [a, b] }, { id: a, component: "Text", text: "" }, { id: b, component: "Text", text: "" }] as Component[] }; } },
  ];
  const data: Insertable[] = collections.flatMap((c): Insertable[] => {
    const existing = views.find((v) => v.collection === c.id);
    return [
      { id: `view:${c.id}`, label: c.name, family: "Views", make: () => {
        const viewId = `v_${slug(c.name)}_${shortId(4)}`;
        const view: View = { id: viewId, collection: c.id, layout: "table", fields: existing?.fields ?? c.fields.filter((f) => !f.hidden).slice(0, 5).map((f) => f.id), layouts: existing?.layouts ?? {} };
        return { components: [{ id: `view_${shortId(4)}`, component: "CollectionView", view: viewId, size: "small" } as Component], files: [{ path: `views/${viewId}.json`, content: serialise(view) }] };
      } },
      { id: `add:${c.id}`, label: `Add to ${c.name}`, family: "Input", make: one("QuickAdd", { collection: c.id }) },
      { id: `count:${c.id}`, label: `${c.name} count`, family: "Summary", make: () => {
        const name = `q${shortId(5)}`;
        const spec: QuerySpec = { collection: c.id, aggregate: { fn: "count" } };
        return { components: [{ id: `stat_${shortId(4)}`, component: "Stat", label: c.name.split(/\s+/).slice(0, 3).join(" "), value: { "@path": `/data/${name}` } } as Component], data: { [name]: spec } };
      } },
    ];
  });
  return [...basic, ...data];
}
