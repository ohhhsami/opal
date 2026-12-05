import type { CatalogItem, SearchHit } from "@egg/schema";
import type { Catalog } from "./folders.ts";
import { refKey } from "./folders.ts";
export function catalogSearch(c: Catalog, words: string, hits: SearchHit[]): SearchHit[] {
  if (!words.trim()) return hits;
  c.imports();
  const folders = new Map(c.roots().map((f) => [f.id, f]));
  const paths = new Map<string, string>();
  for (const { ref, folder } of c.placements()) {
    if (paths.has(ref)) continue;
    const names: string[] = [],
      seen = new Set<string>();
    for (let id = folder; id && !seen.has(id); ) {
      const f = folders.get(id);
      if (!f) break;
      seen.add(id);
      names.unshift(f.name);
      id = f.parent;
    }
    if (names.length) paths.set(ref, names.join(" › "));
  }
  const toHit = (i: CatalogItem): SearchHit => ({
    ref: refKey(i),
    kind: "place",
    title: i.title,
    at: { item: { kind: i.kind, id: i.id } },
    crumb: paths.get(refKey(i)),
  });
  const originals = new Map(c.items().map((i) => [refKey(i), i]));
  const matched = new Set<string>();
  const shown = hits.flatMap((h) => {
    const source = h.at?.record
      ? "record:" + h.at.record
      : h.kind === "file"
        ? h.ref.split("#")[0]
        : h.at?.page
          ? "page:" + h.at.page
          : ["page", "record"].includes(h.kind)
            ? h.kind + ":" + h.ref
            : null;
    if (!source) return [h];
    if (!originals.has(source)) return [];
    matched.add(source);
    return [{ ...h, crumb: paths.get(source) ?? h.crumb }];
  });
  const needle = words.trim().toLowerCase();
  const extra = [...originals.values()]
    .filter(
      (i) => !matched.has(refKey(i)) && (i.title.toLowerCase().includes(needle) || paths.get(refKey(i))?.toLowerCase().includes(needle)),
    )
    .slice(0, 20)
    .map(toHit);
  return [...shown, ...extra].slice(0, 20);
}
