// What a hatchling adds goes on the egg map: a "why" and a module. Things that were there before are not judged.
import type { Definition, Page } from "@egg/schema";
import type { Report } from "./types.ts";

const RULE = "on-the-map";

export function checkMapped(def: Definition, base: Definition | undefined, report: Report): void {
  if (!base) return;
  const known = new Set(def.egg.modules.map((m) => m.id));
  def.egg.modules.forEach((m, i) => {
    if (!base.egg.modules.some((x) => x.id === m.id) && !m.why) report("egg.json", `/modules/${i}/why`, RULE, `Give the module ${m.id} a "why": one line on what it is for`);
  });
  for (const c of Object.values(def.collections)) {
    if (base.collections[c.id]) continue;
    const file = `collections/${c.id}.json`;
    if (!c.why) report(file, "/why", RULE, `Give ${c.id} a "why": one line on what it holds`);
    if (known.size && !(c.module && known.has(c.module))) report(file, "/module", RULE, `Put ${c.id} in a module listed in egg.json`);
  }
  const moduleOf = (p: Page): string | undefined => {
    for (let x: Page | undefined = p, i = 0; x && i < 20; x = x.parent ? def.pages[x.parent] : undefined, i++) if (x.module) return x.module;
    return undefined;
  };
  for (const p of Object.values(def.pages)) {
    if (base.pages[p.id]) continue;
    const file = `pages/${p.id}.json`;
    if (!p.why) report(file, "/why", RULE, `Give ${p.id} a "why": one line on what the page is for`);
    const m = moduleOf(p);
    if (known.size && !(m && known.has(m))) report(file, "/module", RULE, `Put ${p.id} in a module, or under a parent page that has one`);
  }
}
