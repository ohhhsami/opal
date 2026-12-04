// The egg map: one line per thing that exists, so a hatchling knows the whole app without reading it.
// The fixed part is the graph of ids (module, collection, view, page, keeper). The free part, what is inside
// a collection or on a page, shows as a short signature and its "why". Full detail is one zoom away.
import { type Component, type Definition, modulesOf, type Page, pageTree, routinesOf, type TreeNode } from "@egg/schema";

export type MapScope = { module?: string };
type Counts = Record<string, number>;

const why = (w?: string) => (w ? ` · ${w}` : "");

/** What is on a page, as block types with what they point at. Never the props. */
export function pageSignature(page: Page): string {
  const seen = new Map<string, number>();
  const refs: string[] = [];
  for (const c of page.components as Component[]) {
    if (c.component === "Page") continue;
    seen.set(c.component, (seen.get(c.component) ?? 0) + 1);
    const to = [c.view, c.collection].filter((x): x is string => typeof x === "string");
    if (to.length) refs.push(`${c.component}(${to.join(",")})`);
  }
  const plain = [...seen].filter(([k]) => !refs.some((r) => r.startsWith(`${k}(`))).map(([k, n]) => (n > 1 ? `${k}x${n}` : k));
  const data = [...new Set(Object.values(page.data).map((q) => q.collection))];
  return [...plain, ...refs, ...(data.length ? [`data(${data.join(",")})`] : [])].join(" ");
}

function collectionLine(def: Definition, id: string, counts: Counts): string[] {
  const c = def.collections[id];
  if (!c) return [];
  const fields = c.fields.filter((f) => !f.hidden).map((f) => (f.to ? `${f.name}->${f.to}` : f.name)).join(", ");
  const views = Object.values(def.views).filter((v) => v.collection === id)
    .map((v) => `    ${v.id} ${[v.layout, ...Object.keys(v.layouts).filter((l) => l !== v.layout)].join("+")}`);
  return [`  ${c.id} "${c.name}" ${counts[id] ?? 0} · ${fields}${why(c.why)}`, ...views];
}

function pageLines(nodes: TreeNode[], keep: (p: Page) => boolean, depth = 1): string[] {
  return nodes.flatMap((n) => [
    ...(keep(n.page) ? [`${"  ".repeat(depth)}${n.page.id} "${n.page.title}" ${n.page.kind} · ${pageSignature(n.page)}${why(n.page.why)}`] : []),
    ...pageLines(n.children, keep, depth + 1),
  ]);
}

/** The map. Counts are live record counts per collection. A keeper's scope narrows it to its module. */
export function eggMap(def: Definition, counts: Counts = {}, scope: MapScope = {}): string {
  const tree = pageTree(def);
  const moduleOfPage = (p: Page): string | undefined => {
    for (let x: Page | undefined = p, i = 0; x && i < 20; x = x.parent ? def.pages[x.parent] : undefined, i++) if (x.module) return x.module;
    return undefined;
  };
  const keepers = Object.values(def.hatchlings).filter((h) => h.kind === "keeper" && h.module);
  const out: string[] = [];
  for (const m of modulesOf(def)) {
    if (scope.module && m.id !== scope.module) continue;
    const keeper = keepers.find((h) => h.module === m.id);
    const why_ = def.egg.modules.find((x) => x.id === m.id)?.why;
    out.push(`${m.id} "${m.name}"${keeper ? ` keeper ${keeper.id}` : ""}${why(why_)}`);
    for (const c of m.collections) out.push(...collectionLine(def, c, counts));
    out.push(...pageLines(tree, (p) => moduleOfPage(p) === m.id));
  }
  if (!scope.module) {
    const known = new Set(def.egg.modules.map((m) => m.id));
    const loose = Object.values(def.collections).filter((c) => !c.module || !known.has(c.module));
    const loosePages = pageLines(tree, (p) => { const m = moduleOfPage(p); return !m || !known.has(m); });
    if (loose.length || loosePages.length) {
      out.push("(no module)");
      for (const c of loose) out.push(...collectionLine(def, c.id, counts));
      out.push(...loosePages);
    }
    // Every hatchling but the keepers named above, with its job, so a need is grown onto the one that has it.
    const others = Object.values(def.hatchlings).filter((h) => !keepers.includes(h)).map((h) => `${h.id} ${h.kind}${h.module ? ` in ${h.module}` : ""} "${h.job}" ${routinesOf(h).map((r) => r.name).join("/") || "when asked"}`);
    if (others.length) out.push(`Opal and helpers: ${others.join(", ")}`);
  }
  return out.join("\n") || "(empty: nothing built yet)";
}

/** What changed between two maps, line by line. Empty when nothing did. */
export function mapChanges(before: string, now: string): string {
  const a = new Set(before.split("\n"));
  const b = new Set(now.split("\n"));
  return [...[...a].filter((l) => !b.has(l)).map((l) => `- ${l.trim()}`), ...[...b].filter((l) => !a.has(l)).map((l) => `+ ${l.trim()}`)].join("\n");
}

/** A page in full outline: each block with its id, type, label and what it points at. For the zoom. */
export function pageOutline(page: Page): string {
  const byId = new Map((page.components as Component[]).map((c) => [c.id, c]));
  const line = (c: Component, depth: number): string[] => {
    const bits = ["label", "title", "view", "collection"].map((k) => c[k]).filter((v): v is string => typeof v === "string");
    const value = c.value && typeof c.value === "object" && "@path" in c.value ? String((c.value as { "@path": string })["@path"]) : "";
    const kids = Array.isArray(c.children) ? (c.children as string[]) : [];
    return [`${"  ".repeat(depth)}${c.id} ${c.component}${bits.length ? ` ${bits.map((b) => JSON.stringify(b)).join(" ")}` : ""}${value ? ` ${value}` : ""}`,
      ...kids.flatMap((k) => (byId.get(k) ? line(byId.get(k)!, depth + 1) : []))];
  };
  const root = byId.get("root");
  const data = Object.entries(page.data).map(([k, q]) => `  /data/${k} ${JSON.stringify(q)}`);
  return [`${page.id} "${page.title}" ${page.kind}${page.parent ? ` parent=${page.parent}` : ""}${page.module ? ` module=${page.module}` : ""}`, ...data, ...(root ? line(root, 1) : [])].join("\n");
}
