import { scopeAllows, type Definition, type Hatchling } from "@egg/schema";
import { allowedDirs } from "../definition/classify.ts";

/**
 * The definition files a hatchling may change: its module's pages, the views of what it reads, and the modules
 * list when it may add pages. A hatchling with no module sees every file in the folders it may change.
 */
export function editable(h: Hatchling, def: Definition, files: Record<string, string>): Record<string, string> {
  const dirs = allowedDirs(h);
  if (!dirs.length) return {};
  const moduleOf = (id: string, seen = new Set<string>()): string | undefined => {
    const p = def.pages[id];
    if (!p || seen.has(id)) return undefined;
    seen.add(id);
    return p.module ?? (p.parent ? moduleOf(p.parent, seen) : undefined);
  };
  const reads = (collection: string) => scopeAllows(h.scope.read, collection);
  const out: Record<string, string> = {};
  for (const [path, content] of Object.entries(files)) {
    const [dir, file] = path.split("/");
    if (path === "egg.json") { if (dirs.includes("pages")) out[path] = content; continue; }
    if (!file || !dirs.includes(dir!) || dir === "collections") continue;
    const id = file.replace(/\.json$/, "");
    if (dir === "pages" && h.module && moduleOf(id) !== h.module) continue;
    if (dir === "views" && def.views[id] && !reads(def.views[id]!.collection)) continue;
    out[path] = content;
  }
  return out;
}
