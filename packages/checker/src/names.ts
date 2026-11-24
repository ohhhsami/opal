// Names a hatchling gives things: no emoji, ever. Meaning is carried by an icon from the set and by colour.
// Names that were already there before the change are the user's, and are not judged.
import { type Definition, hasEmoji } from "@egg/schema";
import type { Report } from "./types.ts";

const RULE = "no-emoji";
const say = (what: string) => `No emoji in ${what}. Use plain words, and give it an icon or a colour instead`;

export function checkNames(def: Definition, base: Definition | undefined, report: Report): void {
  const bad = (now: string | null | undefined, before: string | null | undefined) => !!now && now !== before && hasEmoji(now);
  def.egg.modules.forEach((m, i) => {
    if (bad(m.name, base?.egg.modules.find((x) => x.id === m.id)?.name)) report("egg.json", `/modules/${i}/name`, RULE, say("a module's name"));
  });
  for (const c of Object.values(def.collections)) {
    const file = `collections/${c.id}.json`;
    const was = base?.collections[c.id];
    if (bad(c.name, was?.name)) report(file, "/name", RULE, say("a collection's name"));
    c.fields.forEach((f, i) => {
      const old = was?.fields.find((x) => x.id === f.id);
      if (bad(f.name, old?.name)) report(file, `/fields/${i}/name`, RULE, say("a field's name"));
      (f.options ?? []).forEach((o, j) => {
        if (bad(o.name, old?.options?.find((x) => x.id === o.id)?.name)) report(file, `/fields/${i}/options/${j}/name`, RULE, say("an option's name"));
      });
    });
  }
  for (const v of Object.values(def.views)) if (bad(v.name, base?.views[v.id]?.name)) report(`views/${v.id}.json`, "/name", RULE, say("a view's name"));
  for (const p of Object.values(def.pages)) if (bad(p.title, base?.pages[p.id]?.title)) report(`pages/${p.id}.json`, "/title", RULE, say("a page's title"));
  for (const h of Object.values(def.hatchlings)) if (bad(h.name, base?.hatchlings[h.id]?.name)) report(`hatchlings/${h.id}.json`, "/name", RULE, say("a hatchling's name"));
}
