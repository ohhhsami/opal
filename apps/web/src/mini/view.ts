// Which screen the mini window shows for the thing a hatchling is working on, and which of its blocks are
// still to come. Pure: it reads two definitions (the app as it is, and the app with the run's drafts laid over).
import { type Definition, type Page, View } from "@egg/schema";
import type { Target } from "../wisp/act.ts";

export type MiniView = {
  page: Page;
  /** The page is not part of the app yet: it is being made. */
  fresh: boolean;
  /** A page the owner can go to. A made-up one that only holds a collection is not. */
  real: boolean;
  /** Blocks named by the page and not written yet, in order. The first is the one being written. */
  missing: string[];
  /** A view made up for a collection that has none, to show it with. */
  view?: View;
};

const blank = (id: string): Page => ({ id, title: "", order: "m", kind: "page", data: {}, components: [] });

/** Every block a page names as a child and does not hold yet. */
export function missingOf(page: Page): string[] {
  const have = new Set(page.components.map((c) => c.id));
  const out: string[] = [];
  const want = (id: unknown) => { if (typeof id === "string" && !have.has(id) && !out.includes(id)) out.push(id); };
  for (const c of page.components) {
    if (Array.isArray(c.children)) c.children.forEach(want);
    if (Array.isArray(c.tabs)) c.tabs.forEach((t) => want((t as { child?: unknown } | null)?.child));
  }
  return out;
}

const uses = (page: Page, over: Definition, collection: string, view?: string): number => {
  let best = 0;
  for (const c of page.components) {
    if (view && c.view === view) return 3;
    if (typeof c.view === "string" && over.views[c.view]?.collection === collection) best = Math.max(best, 2);
    else if (c.collection === collection) best = Math.max(best, 1);
  }
  return best;
};

/**
 * The screen for a target. A page is itself. A collection, a view or a record is shown on the page that holds
 * it best, or alone when no page holds it yet.
 */
export function miniView(target: Target, base: Definition, over: Definition, collectionOf: (record: string) => string | undefined): MiniView | null {
  if (target.card || target.stage) return null;
  if (target.page) {
    const page = over.pages[target.page] ?? blank(target.page);
    return { page, fresh: !base.pages[target.page], real: !!base.pages[target.page], missing: missingOf(page) };
  }
  const id = target.collection ?? (target.view ? over.views[target.view]?.collection : undefined) ?? (target.record ? collectionOf(target.record) : undefined);
  if (!id) return target.view ? { page: blank("p_mini"), fresh: true, real: false, missing: [] } : null;
  const collection = over.collections[id];
  const fresh = !base.collections[id];
  if (!collection) return { page: blank("p_mini"), fresh: true, real: false, missing: [] };
  let best: Page | null = null, score = 0;
  for (const page of Object.values(over.pages)) {
    if (page.kind === "record") continue;
    const s = uses(page, over, id, target.view);
    if (s > score) { best = page; score = s; }
  }
  if (best) return { page: best, fresh: !base.pages[best.id], real: !!base.pages[best.id], missing: missingOf(best) };
  const made = Object.values(over.views).find((v) => v.collection === id) ? undefined : View.parse({ id: "v_mini", collection: id });
  const view = made?.id ?? (target.view && over.views[target.view] ? target.view : Object.values(over.views).find((v) => v.collection === id)!.id);
  const page: Page = { id: "p_mini", title: collection.name, icon: collection.icon, order: "m", kind: "page", data: {}, components: [{ id: "root", component: "Page", children: ["v"] }, { id: "v", component: "CollectionView", view, size: "large", switcher: false }] };
  return { page, fresh, real: false, missing: [], view: made };
}
