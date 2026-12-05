// Pages: first against the catalogue (components, props, options, allowed parents), then Egg's own rules
// (every binding and reference resolves, anti-slop rules hold, the page fits its panel).
import { blockOf, type BlockDef, FUNCTIONS, type Prop, ROW_BUDGET } from "@egg/blocks/defs";
import { type Collection, type Component, type Definition, fieldOf, isBinding, type Page } from "@egg/schema";
import { checkQuery } from "./data.ts";
import { fillerIn, outsideVocabulary, words } from "./slop.ts";
import type { CheckOptions, Report } from "./types.ts";

const FIELD_OF_BLOCK: Record<string, string> = {
  TextField: "text", NumberField: "number", MoneyField: "money", DateField: "date", DateRangeField: "date-range", SelectField: "select",
  MultiSelectField: "multi-select", CheckboxField: "checkbox", RatingField: "rating", ProgressField: "progress", PersonField: "person", UrlField: "url",
  EmailField: "email", PhoneField: "phone", FileField: "file", ImageField: "image", RelationField: "relation", FormulaField: "formula",
};

type Ctx = { def: Definition; page: Page; file: string; report: Report; opts: CheckOptions; byId: Map<string, Component>; baseText: Set<string> };

function childIds(c: Component, block: BlockDef): string[] {
  const out: string[] = [];
  for (const [key, prop] of Object.entries(block.props)) {
    const v = c[key];
    if (v === undefined) continue;
    if (prop.meta.kind === "children") out.push(...(v as string[]));
    else if (prop.meta.kind === "child") out.push(v as string);
    else if (prop.meta.kind === "items") for (const [k, p] of Object.entries(prop.meta.shape)) if (p.meta.kind === "child") for (const item of v as Record<string, string>[]) out.push(item[k]!);
  }
  return out;
}

function collectionFor(c: Component, ctx: Ctx): Collection | undefined {
  if (typeof c.collection === "string") return ctx.def.collections[c.collection];
  if (typeof c.view === "string") return ctx.def.collections[ctx.def.views[c.view]?.collection ?? ""];
  return ctx.page.collection ? ctx.def.collections[ctx.page.collection] : undefined;
}

/** A LinkedTable's relation joins its collection and the record page's collection, from either side. */
function checkJoin(c: Component, id: string, ctx: Ctx, at: string): void {
  const { def, page, report, file } = ctx;
  const other = def.collections[c.collection as string];
  const own = page.collection ? def.collections[page.collection] : undefined;
  if (!own) return report(file, at, "field-context", `LinkedTable belongs on a page of kind "record"`, "INTEGRITY_ERROR");
  if (!other) return;
  const there = fieldOf(other, id), here = fieldOf(own, id);
  const joins = (there?.type === "relation" && there.to === own.id) || (here?.type === "relation" && here.to === other.id);
  if (!joins) report(file, at, "ref-resolves", `${id} must be a relation field of ${other.name} pointing to ${own.name}, or of ${own.name} pointing to ${other.name}`, "INTEGRITY_ERROR");
}

function checkText(value: string, prop: Extract<Prop["meta"], { kind: "text" }>, block: BlockDef, at: string, ctx: Ctx): void {
  const { report, file } = ctx;
  if (!value) return;
  if (!prop.rich) { const bad = outsideVocabulary(value); if (bad) report(file, at, "vocabulary-only", `No ${bad} in text. Use blocks and their options`); }
  if (ctx.opts.author !== "hatchling" || ctx.baseText.has(`${at}=${value}`)) return;
  if (block.tags?.includes("user-text") && !ctx.opts.delivered) return report(file, at, "no-explaining", `${block.name} is for the user's own writing. Place it empty`);
  if (words(value) > prop.maxWords) report(file, at, "word-budget", `At most ${prop.maxWords} words here, this has ${words(value)}. Name the thing, do not describe it`);
  const filler = fillerIn(value);
  if (filler) report(file, at, "no-filler", `Remove the filler phrase "${filler.trim()}"`);
}

function checkProp(c: Component, key: string, prop: Prop, value: unknown, block: BlockDef, at: string, ctx: Ctx): void {
  const { def, report, file, page } = ctx;
  const m = prop.meta;
  switch (m.kind) {
    case "text": return checkText(value as string, m, block, at, ctx);
    case "collection": if (!def.collections[value as string]) report(file, at, "ref-resolves", `No collection ${value}`, "INTEGRITY_ERROR"); return;
    case "view": if (!def.views[value as string]) report(file, at, "ref-resolves", `No view ${value}. Create views/${value}.json`, "INTEGRITY_ERROR"); return;
    case "page": if (!def.pages[value as string]) report(file, at, "ref-resolves", `No page ${value}`, "INTEGRITY_ERROR"); return;
    case "hatchling": if (!def.hatchlings[value as string] && value !== "h_first") report(file, at, "ref-resolves", `No helper ${value}`, "INTEGRITY_ERROR"); return;
    case "field": {
      // The relation that joins a LinkedTable to its record may sit on either collection.
      if (block.name === "LinkedTable" && key === "field") return checkJoin(c, value as string, ctx, at);
      const col = collectionFor(c, ctx);
      if (!col) return report(file, at, "field-context", `${block.name} names fields but no collection is in context`, "INTEGRITY_ERROR");
      const ids = m.many ? (value as string[]) : [value as string];
      ids.forEach((id, i) => {
        const f = fieldOf(col, id);
        if (!f) report(file, m.many ? `${at}/${i}` : at, "ref-resolves", `${id} is not a field of ${col.name} (${col.id})`, "INTEGRITY_ERROR");
        else if (m.types && !m.types.includes(f.type)) report(file, m.many ? `${at}/${i}` : at, "field-type", `${block.name}.${key} needs a ${m.types.join(" or ")} field, and ${f.name} is ${f.type}`);
        if (ids.indexOf(id) !== i) report(file, `${at}/${i}`, "no-repeats", `${id} appears twice`);
      });
      return;
    }
    case "bound": {
      const path = (value as { "@path": string })["@path"];
      const [, root, name, ...rest] = path.split("/");
      if (root === "record") {
        const col = page.collection ? def.collections[page.collection] : undefined;
        if (!col) return report(file, at, "binding-resolves", `/record paths need a page of kind "record" with a collection`, "INTEGRITY_ERROR");
        const f = fieldOf(col, name ?? "");
        if (!f) return report(file, at, "binding-resolves", `${name} is not a field of ${col.name}`, "INTEGRITY_ERROR");
        const want = FIELD_OF_BLOCK[block.name];
        if (want && want !== f.type) report(file, at, "field-type", `${block.name} shows a ${want} value, and ${f.name} is ${f.type}. Use the matching field block`);
        return;
      }
      if (root !== "data" || !name || rest.length) return report(file, at, "binding-resolves", `Bind to /data/<query name> or /record/<field id>, not ${path}`, "INTEGRITY_ERROR");
      const q = page.data[name];
      if (!q) return report(file, at, "binding-resolves", `No query named "${name}" in this page's data`, "INTEGRITY_ERROR");
      const shape = q.aggregate ? (q.group ? "groups" : "number") : "rows";
      if (m.type !== "any" && m.type !== shape) report(file, at, "binding-shape", `${block.name}.${key} needs ${m.type === "number" ? "a single number (an aggregate without group)" : m.type === "groups" ? "groups (an aggregate with group)" : m.type}, and /data/${name} gives ${shape}`);
      return;
    }
    case "action": {
      const call = (value as { functionCall: { "@call": string; args: Record<string, unknown> } }).functionCall;
      const fn = FUNCTIONS[call["@call"] as keyof typeof FUNCTIONS];
      if (!fn) return report(file, at, "known-function", `Unknown function ${call["@call"]}`, "UNKNOWN_FUNCTION");
      const r = fn.args.safeParse(call.args);
      if (!r.success) return report(file, `${at}/functionCall/args`, "function-args", r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), "INVALID_FUNCTION_CALL");
      const args = call.args as Record<string, string>;
      if (args.page && !def.pages[args.page]) report(file, `${at}/functionCall/args/page`, "ref-resolves", `No page ${args.page}`, "INTEGRITY_ERROR");
      if (args.collection && !def.collections[args.collection]) report(file, `${at}/functionCall/args/collection`, "ref-resolves", `No collection ${args.collection}`, "INTEGRITY_ERROR");
      return;
    }
    case "items":
      (value as Record<string, unknown>[]).forEach((item, i) => {
        for (const [k, p] of Object.entries(m.shape)) if (item[k] !== undefined) checkProp(c, k, p, item[k], block, `${at}/${i}/${k}`, ctx);
      });
      return;
    case "raw": {
      if (block.name === "Embed" || block.name === "Code" || block.name === "Diagram" || block.name === "Sheet") return;
      if (typeof value === "string" && outsideVocabulary(value)) report(file, at, "vocabulary-only", `No ${outsideVocabulary(value)} here`);
      return;
    }
    default: return;
  }
}

export function checkPage(page: Page, def: Definition, report: Report, opts: CheckOptions): void {
  const file = `pages/${page.id}.json`;
  if (page.parent && !def.pages[page.parent]) report(file, "/parent", "parent-exists", `No page ${page.parent}`, "INTEGRITY_ERROR");
  for (let p: Page | undefined = page, n = 0; p?.parent; p = def.pages[p.parent], n++) if (n > 40) { report(file, "/parent", "no-cycles", "The parent chain loops", "INTEGRITY_ERROR"); break; }
  if (page.module && !def.egg.modules.some((m) => m.id === page.module)) report(file, "/module", "module-exists", `Module ${page.module} is missing from the workspace`, "INTEGRITY_ERROR");
  if (page.kind === "record" && !(page.collection && def.collections[page.collection])) report(file, "/collection", "record-collection", `A record page names an existing collection`, "INTEGRITY_ERROR");
  for (const [name, q] of Object.entries(page.data)) checkQuery(q, def, file, `/data/${name}`, report);

  const byId = new Map<string, Component>();
  page.components.forEach((c, i) => {
    if (byId.has(c.id)) report(file, `/components/${i}/id`, "unique-id", `Component id ${c.id} is used twice`, "INTEGRITY_ERROR");
    byId.set(c.id, c as Component);
  });
  const basePage = opts.base?.pages[page.id];
  const baseText = new Set<string>();
  if (basePage) {
    const collect = (v: unknown, at: string) => {
      if (typeof v === "string") baseText.add(`${at}=${v}`);
      else if (Array.isArray(v)) v.forEach((x, i) => collect(x, `${at}/${i}`));
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) collect(x, `${at}/${k}`);
    };
    for (const c of basePage.components) for (const [k, v] of Object.entries(c)) collect(v, `#${c.id}/${k}`);
  }
  const ctx: Ctx = { def, page, file, report, opts, byId, baseText };
  const root = byId.get("root");
  if (!root) report(file, "/components", "has-root", `One component must have the id "root"`, "INTEGRITY_ERROR");

  const parentOf = new Map<string, Component>();
  const usedQueries = new Map<string, string>();
  const usedViews = new Set<string>();
  let statRows = 0, embeds = 0;
  page.components.forEach((raw, i) => {
    const c = raw as Component;
    const at = `/components/${i}`;
    const block = blockOf(c.component);
    if (!block) return report(file, `${at}/component`, "known-component", `"${c.component}" is not in Opal's catalogue. Call the catalogue tool, or record no_block_fits and use the nearest block`);
    const parsed = block.schema.safeParse(c);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const unknown = issue.code === "unrecognized_keys" ? ` Allowed: ${Object.keys(block.props).join(", ")}` : "";
        report(file, `${at}/${issue.path.join("/")}`, "props", `${block.name}: ${issue.message}.${unknown}`);
      }
      return;
    }
    for (const id of childIds(c, block)) {
      if (!byId.has(id)) report(file, at, "child-exists", `${c.id} names the child "${id}", which is not in components`, "INTEGRITY_ERROR");
      else if (parentOf.has(id)) report(file, at, "one-parent", `"${id}" already sits inside ${parentOf.get(id)!.id}`, "INTEGRITY_ERROR");
      else parentOf.set(id, c);
    }
    if (block.tags?.includes("embed")) embeds++;
    if (c.component === "StatRow") statRows++;
    if (typeof c.view === "string" && block.family === "collection") {
      if (usedViews.has(c.view)) report(file, `${at}/view`, "no-repeats", `The view ${c.view} is already on this page`);
      usedViews.add(c.view);
    }
    for (const [key, prop] of Object.entries(block.props)) {
      const value = c[key];
      if (value === undefined) continue;
      // Text is judged by component id, so reordering components does not make old text look new.
      const textCtx = { ...ctx, baseText: new Set([...baseText].filter((k) => k.startsWith(`#${c.id}/`)).map((k) => k.replace(`#${c.id}/`, `${at}/`))) };
      checkProp(c, key, prop, value, block, `${at}/${key}`, textCtx);
      if (block.tags?.includes("summary") && key === "value" && isBinding(value)) {
        const q = JSON.stringify(page.data[value["@path"].split("/")[2] ?? ""] ?? value);
        if (usedQueries.has(q)) report(file, `${at}/value`, "no-repeats", `This figure is already shown by ${usedQueries.get(q)}`);
        usedQueries.set(q, c.id);
      }
    }
    if (c.component === "QuickAdd" && typeof c.placeholder === "string") {
      const name = def.collections[c.collection as string]?.name.toLowerCase();
      if (name && c.placeholder.toLowerCase().replace(/^(add|new)\s+(an?\s+)?/, "") === name.replace(/s$/, "")) { /* naming the thing is fine */ }
    }
  });

  page.components.forEach((raw, i) => {
    const c = raw as Component;
    const block = blockOf(c.component);
    if (!block) return;
    const parent = parentOf.get(c.id);
    const parentName = c.id === "root" ? "Surface" : parent?.component;
    if (!parentName) return report(file, `/components/${i}`, "reachable", `${c.id} is not placed anywhere. Add it to a parent's children or remove it`, "INTEGRITY_ERROR");
    if (block.allowedParents && !block.allowedParents.includes(parentName)) report(file, `/components/${i}`, "allowed-parents", `${block.name} may only sit inside ${block.allowedParents.join(", ")}, not ${parentName}`, "UNALLOWED_PARENT");
    if (parentName === "StatRow" && c.component !== "Stat") report(file, `/components/${i}`, "allowed-children", `StatRow holds only Stat`, "UNALLOWED_CHILD");
    if (parentName === "Deck" && c.component !== "Slide") report(file, `/components/${i}`, "allowed-children", `Deck holds only Slide`, "UNALLOWED_CHILD");
  });
  if (root && root.component !== "Page") report(file, "/components", "root-is-page", `The root component must be a Page`, "UNALLOWED_PARENT");
  if (statRows > 1) report(file, "/components", "summary-budget", `At most one StatRow per page, this has ${statRows}`);

  // Fits the panel: every block declares its height in rows and the page has a budget.
  const seen = new Set<string>();
  const rowsOf = (id: string): number => {
    const c = byId.get(id);
    const block = c && blockOf(c.component);
    if (!c || !block || seen.has(id)) return 0;
    seen.add(id);
    const rows = typeof block.rows === "number" ? block.rows : block.rows(c, { rowsOf });
    seen.delete(id);
    return Number.isFinite(rows) ? rows : 0;
  };
  const budget = ROW_BUDGET[page.kind] ?? 22;
  const total = root ? rowsOf("root") : 0;
  const flows = ctx.opts.delivered === "document" || ctx.opts.delivered === "presentation";
  if (total > budget && !flows) report(file, "/components", "fits-panel", `This page needs ${total} rows and the panel has ${budget}. Split parallel content into Tabs, ordered input into StepFlow, or use a smaller size on views`);
  void embeds;
}

/** How many rows a page needs, for the app's own fit check. */
export function pageRows(page: Page): number {
  const byId = new Map(page.components.map((c) => [c.id, c as Component]));
  const rowsOf = (id: string): number => {
    const c = byId.get(id);
    const block = c && blockOf(c.component);
    if (!c || !block) return 0;
    try { return typeof block.rows === "number" ? block.rows : block.rows(c, { rowsOf }); } catch { return 0; }
  };
  return rowsOf("root");
}
