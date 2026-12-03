// A page that is one item of a collection: "Australia trip" beside a Trips collection that holds "Sydney, Australia".
// Layout cannot tell (an item page may look like nothing else), so names do: a page named after a record, or one
// more "<something> trip" beside another. New pages are rejected. Old ones are listed for the hatchling to tidy.
import type { Definition, Page } from "@egg/schema";
import { pageModule } from "@egg/schema";
import { siteFix, siteGaps } from "./sites.ts";
import type { Report } from "./types.ts";

/** Record titles by collection id, read by the daemon. The checker itself has no data. */
export type ItemTitles = Record<string, string[]>;

const STOP = new Set(["the", "and", "for", "with", "our", "my", "your", "all", "new", "from", "into", "page", "list", "overview", "home", "plan", "plans"]);

const words = (s: string): string[] => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !STOP.has(w));
const singular = (w: string) => (w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);

const PLAIN = new Set(["page", "sheet", "deck"]);
const plainIn = (def: Definition, module: string | undefined) => Object.values(def.pages).filter((p) => PLAIN.has(p.kind) && pageModule(def, p) === module);
const collectionsIn = (def: Definition, module: string | undefined) => {
  const mine = Object.values(def.collections).filter((c) => c.module === module);
  return mine.length ? mine : Object.values(def.collections);
};

/** Why a page is one item rather than a page, or null. */
export function itemOf(def: Definition, page: Page, items: ItemTitles = {}): string | null {
  if (!PLAIN.has(page.kind)) return null;
  const module = pageModule(def, page);
  const colls = collectionsIn(def, module);
  const nouns = new Set(colls.flatMap((c) => words(c.name).map(singular)));
  const moduleName = def.egg.modules.find((m) => m.id === module)?.name ?? "";
  const generic = new Set([...nouns, ...words(moduleName).map(singular)]);
  const own = words(page.title).map(singular);
  const distinct = own.filter((w) => !generic.has(w));
  if (!distinct.length) return null;
  // Named after a record of its module.
  for (const c of colls) {
    const hit = (items[c.id] ?? []).find((t) => words(t).map(singular).some((w) => distinct.includes(w)));
    if (hit) return `${page.title} is one of ${c.name}: the record "${hit}" already holds it`;
  }
  // One more "<something> <item noun>" beside another.
  const noun = own.find((w) => nouns.has(w));
  if (!noun) return null;
  const twin = plainIn(def, module).find((q) => {
    if (q.id === page.id) return false;
    const theirs = words(q.title).map(singular);
    return theirs.includes(noun) && theirs.some((w) => !generic.has(w) && !distinct.includes(w));
  });
  return twin ? `${page.title} and ${twin.title} are each one ${noun}` : null;
}

const FIX = "Many of one thing is a collection: make each a record, list them on one page, and show one with a page of kind record";

export function checkItemPages(def: Definition, base: Definition | undefined, items: ItemTitles | undefined, report: Report): void {
  for (const p of Object.values(def.pages)) {
    if (base?.pages[p.id]) continue;
    const why = itemOf(def, p, items);
    if (why) report(`pages/${p.id}.json`, "/title", "one-page-per-item", `${why}. ${FIX}`);
  }
}

/**
 * Where an egg built before these rules still breaks them, one line each, by module. It goes to the hatchling
 * with the map so it tidies them; the checker does not block a change for what was already there.
 */
export function tidyList(def: Definition, items: ItemTitles = {}): { module?: string; line: string }[] {
  const out: { module?: string; line: string }[] = [];
  const loose = Object.values(def.pages).filter((p) => p.kind === "home" && !p.module);
  if (def.egg.modules.length > 1) for (const p of loose) out.push({ line: `${p.id} "${p.title}" is a home page outside any module. Home is the room: move what only it shows to the module overviews, then remove it` });
  for (const m of def.egg.modules) {
    const mine = Object.values(def.pages).filter((p) => p.kind !== "record" && pageModule(def, p) === m.id);
    if (mine.length && !mine.some((p) => p.kind === "home")) out.push({ module: m.id, line: `${m.name} has no overview. Add its page of kind home, with "module": "${m.id}"` });
    const item = mine.map((p) => [p, itemOf(def, p, items)] as const).filter(([, why]) => why);
    if (item.length) out.push({ module: m.id, line: `${item.map(([p]) => `${p.id} "${p.title}"`).join(", ")} ${item.length > 1 ? "are items" : "is an item"}, not pages. Make each a record of its collection (move what the page holds into it), make sure the collection has a page of kind record, link nothing to the old pages, then remove them` });
  }
  for (const g of siteGaps(def)) out.push({ module: pageModule(def, g.page), line: `${g.page.id} ${siteFix(def, g.page, g.collections)}` });
  return out;
}
