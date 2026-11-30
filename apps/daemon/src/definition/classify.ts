// Confine and classify. Additive changes apply; destructive or wide changes wait for the user.
import type { Definition, Hatchling } from "@egg/schema";

const DIRS = ["collections", "views", "pages", "recipes", "migrations"] as const;

export function allowedDirs(h: Hatchling): string[] {
  const d = h.scope.definition;
  return d === true ? [...DIRS] : d === false ? [] : d;
}

/** Paths in a run's diff that its hatchling's scope does not allow. */
export function outsideScope(paths: string[], h: Hatchling): string[] {
  const dirs = allowedDirs(h);
  return paths.filter((p) => {
    if (p === `hatchlings/${h.id}.notes.md` || p.startsWith("notes/deferred/")) return false;
    if (p === "egg.json") return !(dirs.includes("pages") || dirs.includes("collections"));
    if (p === "RULES.md") return !dirs.includes("rules");
    if (p.startsWith("sites/")) return !dirs.includes("pages");
    const dir = p.split("/")[0]!;
    return !dirs.includes(dir);
  });
}

/** Reasons a change must wait for the user. Empty means it is additive and applies. */
export function destructiveReasons(base: Definition, next: Definition, changed: string[]): string[] {
  const reasons: string[] = [];
  for (const kind of ["collections", "views", "pages"] as const) {
    for (const id of Object.keys(base[kind])) {
      if (!next[kind][id]) reasons.push(`Removes ${kind === "collections" ? "the collection" : kind === "views" ? "the view" : "the page"} ${(base[kind][id] as { name?: string; title?: string }).name ?? (base[kind][id] as { title?: string }).title ?? id}`);
    }
  }
  for (const [id, before] of Object.entries(base.collections)) {
    const after = next.collections[id];
    if (!after) continue;
    for (const f of before.fields) {
      const g = after.fields.find((x) => x.id === f.id);
      if (!g) reasons.push(`Removes the field ${f.name} from ${before.name}`);
      else if (g.type !== f.type) reasons.push(`Changes ${before.name} › ${f.name} from ${f.type} to ${g.type}`);
      else if (g.hidden && !f.hidden) reasons.push(`Hides the field ${f.name} of ${before.name}`);
      else if (f.options && g.options && f.options.some((o) => !g.options!.some((x) => x.id === o.id))) reasons.push(`Removes options from ${before.name} › ${f.name}`);
    }
  }
  for (const p of changed) {
    if (p === "RULES.md") reasons.push("Edits the house rules");
    if (p.startsWith("migrations/")) reasons.push("Rewrites stored values");
    if (p.startsWith("hatchlings/") && p.endsWith(".json")) reasons.push(base.hatchlings[p.slice(11, -5)] ? "Changes a hatchling" : "Adds a hatchling");
  }
  if (changed.includes("egg.json")) {
    const strip = (d: Definition) => JSON.stringify({ ...d.egg, modules: [] });
    if (strip(base) !== strip(next)) reasons.push("Changes the egg's settings");
    if (base.egg.modules.some((m) => !next.egg.modules.some((x) => x.id === m.id))) reasons.push("Removes a module");
  }
  return [...new Set(reasons)];
}
