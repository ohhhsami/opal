// The definition: what the app is. One entity per file, loaded from a map of path to text.
import { z } from "zod";
import { Collection } from "./collection.ts";
import { clampCreature, CREATURE_ID, type CreatureDoc } from "./creature.ts";
import { Hatchling } from "./hatchling.ts";
import type { ModuleFocus } from "./focus.ts";
import { EggFile, Page, Recipe, View } from "./page.ts";

export type Definition = {
  egg: EggFile;
  rules: string;
  collections: Record<string, Collection>;
  views: Record<string, View>;
  pages: Record<string, Page>;
  hatchlings: Record<string, Hatchling>;
  recipes: Record<string, Recipe>;
  notes: Record<string, string>;
  migrations: Record<string, unknown>;
  deferred: Record<string, unknown>;
  /** Creatures made in this egg, as documents (plan/37-creatures.md). A hatchling's body names one as `own:<id>`. */
  creatures: Record<string, CreatureDoc>;
};

export type LoadIssue = { file: string; path: string; code: "VALIDATION_FAILED" | "INTEGRITY_ERROR"; rule: string; message: string };

export const DEFINITION_DIRS = ["collections", "views", "pages", "hatchlings", "recipes", "migrations", "notes", "creatures"] as const;

const KINDS: { dir: string; schema: z.ZodType; key: "collections" | "views" | "pages" | "hatchlings" | "recipes" }[] = [
  { dir: "collections", schema: Collection, key: "collections" },
  { dir: "views", schema: View, key: "views" },
  { dir: "pages", schema: Page, key: "pages" },
  { dir: "hatchlings", schema: Hatchling, key: "hatchlings" },
  { dir: "recipes", schema: Recipe, key: "recipes" },
];

export const filePathOf = (kind: "collections" | "views" | "pages" | "hatchlings" | "recipes", id: string) => `${kind}/${id}.json`;

export function emptyDefinition(name = "Opal"): Definition {
  return {
    egg: EggFile.parse({ name, format: 1 }),
    rules: "", collections: {}, views: {}, pages: {}, hatchlings: {}, recipes: {}, notes: {}, migrations: {}, deferred: {}, creatures: {},
  };
}

const pointer = (path: PropertyKey[]) => "/" + path.map(String).join("/");

/** Parses every definition file. Schema failures are returned, never thrown, so the caller can report them all. */
export function loadDefinition(files: Record<string, string>): { definition: Definition; issues: LoadIssue[] } {
  const definition = emptyDefinition();
  const issues: LoadIssue[] = [];
  const json = (file: string): unknown => {
    try { return JSON.parse(files[file]!); } catch (e) {
      issues.push({ file, path: "/", code: "VALIDATION_FAILED", rule: "json", message: `Not valid JSON: ${(e as Error).message}` });
      return undefined;
    }
  };
  const take = (file: string, schema: z.ZodType, raw: unknown): unknown => {
    const r = schema.safeParse(raw);
    if (r.success) return r.data;
    for (const issue of r.error.issues) {
      issues.push({ file, path: pointer(issue.path), code: "VALIDATION_FAILED", rule: "schema", message: issue.message });
    }
    return undefined;
  };
  for (const file of Object.keys(files).sort()) {
    if (file === "egg.json") {
      const egg = take(file, EggFile, json(file));
      if (egg) definition.egg = egg as EggFile;
      continue;
    }
    if (file === "RULES.md") { definition.rules = files[file]!; continue; }
    const [dir, name, ...rest] = file.split("/");
    if (dir === "hatchlings" && name?.endsWith(".notes.md")) { definition.notes[name.replace(".notes.md", "")] = files[file]!; continue; }
    if (dir === "migrations" && name?.endsWith(".json")) { const raw = json(file); if (raw) definition.migrations[name.replace(".json", "")] = raw; continue; }
    if (dir === "notes" && name === "deferred" && rest[0]?.endsWith(".json")) { const raw = json(file); if (raw) definition.deferred[rest[0].replace(".json", "")] = raw; continue; }
    // A creature is clamped, never refused: what is wrong with it was said when it was written.
    if (dir === "creatures" && name?.endsWith(".json") && !rest.length) {
      const id = name.slice(0, -5);
      if (!CREATURE_ID.test(id)) { issues.push({ file, path: "/", code: "VALIDATION_FAILED", rule: "layout", message: "A creature's file is named by its id" }); continue; }
      const raw = json(file);
      if (raw !== undefined) definition.creatures[id] = { ...clampCreature(raw).doc, id };
      continue;
    }
    const kind = KINDS.find((k) => k.dir === dir);
    if (!kind || !name?.endsWith(".json") || rest.length) {
      if (!file.startsWith(".") && !file.endsWith(".md")) issues.push({ file, path: "/", code: "VALIDATION_FAILED", rule: "layout", message: "This file does not belong in a definition" });
      continue;
    }
    const raw = json(file);
    if (raw === undefined) continue;
    const entity = take(file, kind.schema, raw) as { id: string } | undefined;
    if (!entity) continue;
    if (`${entity.id}.json` !== name) {
      issues.push({ file, path: "/id", code: "INTEGRITY_ERROR", rule: "id-matches-file", message: `id "${entity.id}" must match the file name` });
      continue;
    }
    (definition[kind.key] as Record<string, unknown>)[entity.id] = entity;
  }
  return { definition, issues };
}

/** Stable serialisation, so a user edit and a hatchling edit produce the same file. */
export const serialise = (entity: unknown): string => JSON.stringify(entity, null, 2) + "\n";

/** Modules are named in egg.json; anything unassigned belongs to the egg's own "home" module. */
export function modulesOf(definition: Definition): { id: string; name: string; icon?: string; color?: string; focus?: ModuleFocus; collections: string[]; pages: string[] }[] {
  const out = definition.egg.modules.map((m) => ({ ...m, collections: [] as string[], pages: [] as string[] }));
  for (const c of Object.values(definition.collections)) out.find((m) => m.id === c.module)?.collections.push(c.id);
  for (const p of Object.values(definition.pages)) out.find((m) => m.id === p.module)?.pages.push(p.id);
  return out;
}

export type TreeNode = { page: Page; children: TreeNode[] };
/** Navigation is derived from each page's parent and order. There is no navigation file. */
export function pageTree(definition: Definition): TreeNode[] {
  const nodes = new Map(Object.values(definition.pages).map((page) => [page.id, { page, children: [] as TreeNode[] }]));
  const roots: TreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.page.parent ? nodes.get(node.page.parent) : undefined;
    (parent && parent !== node ? parent.children : roots).push(node);
  }
  const sort = (list: TreeNode[]) => { list.sort((a, b) => (a.page.order < b.page.order ? -1 : a.page.order > b.page.order ? 1 : a.page.id < b.page.id ? -1 : 1)); list.forEach((n) => sort(n.children)); };
  sort(roots);
  return roots;
}

/**
 * The module a page belongs to. Home is the room, so an egg has no home page of its own. A home page made without
 * a module, from before that, is the overview of an egg's only module. With several modules it belongs to none:
 * it was about everything, and giving it to the first one put other modules' pages inside it.
 */
export function pageModule(definition: Definition, page: Page): string | undefined {
  return page.module ?? (page.kind === "home" && definition.egg.modules.length === 1 ? definition.egg.modules[0]!.id : undefined);
}

/** The page a module opens on: its overview (kind home), else its first page. */
export function moduleHome(definition: Definition, moduleId: string): Page | undefined {
  const mine = Object.values(definition.pages).filter((p) => p.kind !== "record" && pageModule(definition, p) === moduleId).sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : 1));
  return mine.find((p) => p.kind === "home" && p.module) ?? mine.find((p) => p.kind === "home") ?? mine[0];
}

/** Where a kept card goes when no page is named: an overview page. It is not where the app opens; that is the room. */
export function homePage(definition: Definition): Page | undefined {
  const pages = Object.values(definition.pages);
  return pages.find((p) => p.kind === "home" && !p.module) ?? pages.find((p) => p.kind === "home") ?? pageTree(definition)[0]?.page;
}

export function breadcrumbs(definition: Definition, pageId: string): Page[] {
  const out: Page[] = [];
  const seen = new Set<string>();
  let p: Page | undefined = definition.pages[pageId];
  while (p && !seen.has(p.id)) { out.unshift(p); seen.add(p.id); p = p.parent ? definition.pages[p.parent] : undefined; }
  return out;
}
