// Reference integrity for collections, views and queries: every field named exists and supports the operation.
import { type Collection, type Definition, DATED, fieldOf, INPUTS_FOR, type Filter, formulaRefs, layoutNeed, NUMERIC, parseFormula, type QuerySpec } from "@egg/schema";
import { mappingProblems } from "./personal.ts";
import type { Report, CheckOptions } from "./types.ts";

export function checkCollections(def: Definition, report: Report,opts:CheckOptions): void {
  const modules = new Set(def.egg.modules.map((m) => m.id));
  for (const c of Object.values(def.collections)) {
    const file = `collections/${c.id}.json`;
    const old=opts.base?.collections[c.id]?.personal?.mappings ?? [];
    for (const [i,mapping] of (c.personal?.mappings ?? []).entries()) {
      // A changed field may invalidate an existing mapping. The index suppresses it and queues repair.
      if (old.some(m=>JSON.stringify(m)===JSON.stringify(mapping))) continue;
      for (const problem of mappingProblems(c,mapping,def,opts.sourceRead)) report(file,`/personal/mappings/${i}`,"personal-evidence",problem,"INTEGRITY_ERROR");
    }
    const ids = new Set<string>();
    c.fields.forEach((f, i) => {
      const at = `/fields/${i}`;
      if (ids.has(f.id)) report(file, `${at}/id`, "unique-field-id", `Field id ${f.id} is used twice`, "INTEGRITY_ERROR");
      ids.add(f.id);
      if ((f.type === "select" || f.type === "multi-select") && !f.options) report(file, at, "select-has-options", `${f.name} needs an options list (it may be empty)`);
      const optionIds = new Set<string>();
      for (const o of f.options ?? []) { if (optionIds.has(o.id)) report(file, `${at}/options`, "unique-option-id", `Option id ${o.id} is used twice`, "INTEGRITY_ERROR"); optionIds.add(o.id); }
      if (f.type === "relation" && (!f.to || !def.collections[f.to])) report(file, `${at}/to`, "relation-target", `${f.name} must link to an existing collection`, "INTEGRITY_ERROR");
      if (f.input && !INPUTS_FOR[f.type]?.includes(f.input)) report(file, `${at}/input`, "field-input", `${f.name} is ${f.type}: input may be ${INPUTS_FOR[f.type]?.join(", ") ?? "left out"}`);
      if ((f.unit || f.decimals !== undefined) && !["number", "formula", "rating", "progress"].includes(f.type)) report(file, at, "field-unit", `unit and decimals are for numbers. ${f.name} is ${f.type}`);
      if (f.type === "money" && !f.currency) report(file, `${at}/currency`, "money-has-currency", `${f.name} needs a currency`);
      if (f.type === "formula") {
        try {
          parseFormula(f.formula ?? "");
          for (const ref of formulaRefs(f.formula ?? "")) {
            if (!c.fields.some((x) => x.id === ref || x.name.toLowerCase() === ref.toLowerCase())) report(file, `${at}/formula`, "formula-refs", `The formula names "${ref}", which is not a field of ${c.name}`, "INTEGRITY_ERROR");
          }
        } catch (e) { report(file, `${at}/formula`, "formula-parses", `The formula does not parse: ${(e as Error).message}`); }
      }
    });
    if (!ids.has(c.title)) report(file, "/title", "title-exists", `title must name one of the fields`, "INTEGRITY_ERROR");
    if (c.module && !modules.has(c.module)) report(file, "/module", "module-exists", `Module ${c.module} is missing from the workspace`, "INTEGRITY_ERROR");
  }
}

function checkFilter(filter: Filter | null | undefined, c: Collection, file: string, at: string, report: Report): void {
  if (!filter) return;
  const list = "all" in filter ? filter.all : filter.any;
  list.forEach((cond, i) => {
    const here = `${at}/${"all" in filter ? "all" : "any"}/${i}`;
    if (!("field" in cond)) return checkFilter(cond, c, file, here, report);
    const f = fieldOf(c, cond.field);
    if (!f) return report(file, `${here}/field`, "filter-field", `${cond.field} is not a field of ${c.name}`, "INTEGRITY_ERROR");
    if (cond.within !== undefined && !DATED.includes(f.type)) report(file, `${here}/within`, "filter-op", `"within" needs a date field, and ${f.name} is ${f.type}`);
    if ((f.type === "select" || f.type === "multi-select") && typeof cond.is === "string" && !f.options?.some((o) => o.id === cond.is)) report(file, `${here}/is`, "filter-option", `${cond.is} is not an option id of ${f.name}`, "INTEGRITY_ERROR");
  });
}

export function checkQuery(q: QuerySpec, def: Definition, file: string, at: string, report: Report): Collection | undefined {
  const c = def.collections[q.collection];
  if (!c) { report(file, `${at}/collection`, "query-collection", `No collection ${q.collection}`, "INTEGRITY_ERROR"); return undefined; }
  checkFilter(q.filter, c, file, `${at}/filter`, report);
  q.sort?.forEach((s, i) => { if (!fieldOf(c, s.field)) report(file, `${at}/sort/${i}/field`, "sort-field", `${s.field} is not a field of ${c.name}`, "INTEGRITY_ERROR"); });
  if (q.group && !fieldOf(c, q.group)) report(file, `${at}/group`, "group-field", `${q.group} is not a field of ${c.name}`, "INTEGRITY_ERROR");
  if (q.group && !q.aggregate) report(file, `${at}/group`, "group-needs-aggregate", `A grouped query needs an aggregate`);
  if (q.aggregate) {
    const f = q.aggregate.field ? fieldOf(c, q.aggregate.field) : undefined;
    if (q.aggregate.field && !f) report(file, `${at}/aggregate/field`, "aggregate-field", `${q.aggregate.field} is not a field of ${c.name}`, "INTEGRITY_ERROR");
    if (q.aggregate.fn !== "count" && !q.aggregate.field) report(file, `${at}/aggregate`, "aggregate-needs-field", `${q.aggregate.fn} needs a field`);
    if (f && q.aggregate.fn !== "count" && !NUMERIC.includes(f.type) && f.type !== "formula") report(file, `${at}/aggregate/field`, "aggregate-op", `${q.aggregate.fn} needs a number, and ${f.name} is ${f.type}`);
  }
  return c;
}

export function checkViews(def: Definition, report: Report): void {
  for (const v of Object.values(def.views)) {
    const file = `views/${v.id}.json`;
    const c = checkQuery({ collection: v.collection, filter: v.filter, sort: v.sort }, def, file, "", report);
    if (!c) continue;
    const seen = new Set<string>();
    v.fields.forEach((id, i) => {
      if (!fieldOf(c, id)) report(file, `/fields/${i}`, "view-field", `${id} is not a field of ${c.name}`, "INTEGRITY_ERROR");
      if (seen.has(id)) report(file, `/fields/${i}`, "no-repeats", `${id} appears twice in this view`);
      seen.add(id);
    });
    for (const [layout, settings] of Object.entries(v.layouts)) {
      for (const [key, id] of Object.entries(settings ?? {})) {
        if (typeof id === "string" && id.startsWith("f_") && !fieldOf(c, id)) report(file, `/layouts/${layout}/${key}`, "layout-field", `${id} is not a field of ${c.name}`, "INTEGRITY_ERROR");
      }
    }
    const need = layoutNeed(v, c, v.layout);
    if (need) report(file, "/layout", "layout-need", `The ${v.layout} layout needs ${need === "date" ? "a date field" : need === "select" ? "a select or relation field" : `its field chosen under layouts.${v.layout}`}`);
    for (const [id] of Object.entries(v.summary ?? {})) if (!fieldOf(c, id)) report(file, `/summary/${id}`, "summary-field", `${id} is not a field of ${c.name}`, "INTEGRITY_ERROR");
  }
}

export function checkHatchlings(def: Definition, report: Report): void {
  for (const h of Object.values(def.hatchlings)) {
    const file = `hatchlings/${h.id}.json`;
    for (const key of ["read", "write"] as const) {
      h.scope[key].forEach((ref, i) => {
        if (ref === "*") return;
        const [c, f] = ref.split(".");
        const col = def.collections[c!];
        if (!col || (f && !fieldOf(col, f))) report(file, `/scope/${key}/${i}`, "scope-resolves", `${ref} does not exist`, "INTEGRITY_ERROR");
      });
    }
  }
}
