// Many of one thing is a collection, never a page each. A hatchling that writes a page with the same shape as
// another page of its module is making items into pages: a trip, a meal, a client. It is told to make records.
// And a module that gains pages keeps an overview, so picking the module never lands on one item.
import type { Component, Definition, Page } from "@egg/schema";
import { pageModule } from "@egg/schema";
import type { Report } from "./types.ts";

const MIN_BLOCKS = 4;
const SAME = 0.8;
/** Blocks that name what they show: two lists of different collections are different pages, not items. */
const NAMED = ["view", "collection"];

/** A page's blocks as a bag of kinds, with what the listing blocks show. Text is left out: items differ there. */
function shape(page: Page): Map<string, number> {
  const bag = new Map<string, number>();
  for (const c of page.components as Component[]) {
    if (c.id === "root") continue;
    const named = NAMED.map((k) => c[k]).find((v) => typeof v === "string");
    const key = named ? `${c.component}:${named}` : c.component;
    bag.set(key, (bag.get(key) ?? 0) + 1);
  }
  return bag;
}

function overlap(a: Map<string, number>, b: Map<string, number>): number {
  let both = 0, all = 0;
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(k) ?? 0, y = b.get(k) ?? 0;
    both += Math.min(x, y);
    all += Math.max(x, y);
  }
  return all ? both / all : 0;
}

const touched = (page: Page, base: Definition | undefined) => !base || JSON.stringify(base.pages[page.id]) !== JSON.stringify(page);

export function checkMultiplicity(def: Definition, base: Definition | undefined, report: Report): void {
  const plain = Object.values(def.pages).filter((p) => p.kind === "page" || p.kind === "sheet" || p.kind === "deck");
  const byModule = new Map<string, Page[]>();
  for (const p of plain) {
    const m = pageModule(def, p) ?? "";
    byModule.set(m, [...(byModule.get(m) ?? []), p]);
  }
  for (const pages of byModule.values()) {
    const shapes = new Map(pages.map((p) => [p.id, shape(p)]));
    for (const p of pages) {
      if (base?.pages[p.id]) continue;
      const mine = shapes.get(p.id)!;
      if ([...mine.values()].reduce((s, n) => s + n, 0) < MIN_BLOCKS) continue;
      const twins = pages.filter((q) => q.id !== p.id && overlap(mine, shapes.get(q.id)!) >= SAME);
      if (!twins.length) continue;
      report(`pages/${p.id}.json`, "/components", "one-page-per-item",
        `${p.title} has the same shape as ${twins.map((t) => t.title).join(", ")}. Many of one thing is a collection: make each a record, list them on one page, and show one with a page of kind record`);
    }
  }
  for (const m of def.egg.modules) {
    const mine = Object.values(def.pages).filter((p) => p.kind !== "record" && pageModule(def, p) === m.id);
    if (!mine.length || mine.some((p) => p.kind === "home")) continue;
    if (!mine.some((p) => touched(p, base))) continue;
    report("egg.json", `/modules/${def.egg.modules.indexOf(m)}`, "module-overview", `${m.name} has pages and no overview. Add its page of kind home, with "module": "${m.id}"`);
  }
}
