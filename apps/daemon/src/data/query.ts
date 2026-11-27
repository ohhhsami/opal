// Queries. The daemon narrows in SQL where a condition maps directly onto stored values, then the shared
// evaluator gives the final answer, so the app and the daemon can never disagree about what a query means.
import { type Collection, type Condition, type Definition, display, type EggRecord, fieldOf, type Filter, type QueryResult, QuerySpec, runQuery, type Scope, scopeAllows, TEXTUAL, valueOf, windowBounds, type DateWindow } from "@egg/schema";
import type { Db } from "./db.ts";
import { recordsOf } from "./records.ts";

type Sql = { where: string; params: (string | number)[] } | null;

function compileCondition(c: Condition, collection: Collection): Sql {
  const field = fieldOf(collection, c.field);
  // Only fields whose stored form equals their meaning are narrowed here. The evaluator handles the rest.
  if (!field || !["text", "number", "money", "date", "select", "checkbox", "rating", "progress", "url", "email", "phone", "person"].includes(field.type)) return null;
  const col = `json_extract(data, '$.${field.id}')`;
  const parts: string[] = [];
  const params: (string | number)[] = [];
  if (typeof c.is === "string" || typeof c.is === "number") { parts.push(`${col} = ?`); params.push(c.is); }
  if (c.within && field.type === "date") {
    const [from, to] = windowBounds(c.within as DateWindow);
    if (from) { parts.push(`substr(${col}, 1, 10) >= ?`); params.push(from); }
    if (to) { parts.push(`substr(${col}, 1, 10) <= ?`); params.push(to); }
  }
  if (c.contains && TEXTUAL.includes(field.type)) { parts.push(`${col} LIKE ? ESCAPE '\\'`); params.push(`%${c.contains.replace(/[\\%_]/g, "\\$&")}%`); }
  if (c.empty === false) parts.push(`${col} IS NOT NULL AND ${col} != ''`);
  return parts.length ? { where: parts.join(" AND "), params } : null;
}

function compileFilter(filter: Filter | null | undefined, collection: Collection): Sql {
  if (!filter || !("all" in filter)) return null; // "any" groups are left to the evaluator
  const parts = filter.all.map((f) => ("field" in f ? compileCondition(f, collection) : compileFilter(f, collection))).filter((p): p is NonNullable<Sql> => p !== null);
  return parts.length ? { where: parts.map((p) => `(${p.where})`).join(" AND "), params: parts.flatMap((p) => p.params) } : null;
}

export class QueryError extends Error {}

export function labeller(db: Db, def: Definition): (id: string) => string {
  const cache = new Map<string, string>();
  return (id) => {
    if (cache.has(id)) return cache.get(id)!;
    const row = db.get<{ collection: string; data: string }>("SELECT collection, data FROM records WHERE id = ?", id);
    const c = row && def.collections[row.collection];
    const title = c && fieldOf(c, c.title);
    const label = row && c && title ? display(JSON.parse(row.data)[title.id], title) : id;
    cache.set(id, label);
    return label;
  };
}

export function query(db: Db, def: Definition, input: unknown, scope?: Scope): QueryResult {
  const parsed = QuerySpec.safeParse(input);
  if (!parsed.success) throw new QueryError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const spec = parsed.data;
  const collection = def.collections[spec.collection];
  if (!collection) throw new QueryError(`No collection ${spec.collection}. Collections: ${Object.keys(def.collections).join(", ") || "none yet"}`);
  if (scope && !scopeAllows(scope.read, collection.id) && !collection.fields.some((f) => scopeAllows(scope.read, collection.id, f.id))) throw new QueryError(`Reading ${collection.id} is outside this hatchling's scope`);
  const narrowed = compileFilter(spec.filter, collection);
  const rows = recordsOf(db, collection.id, narrowed ? `AND ${narrowed.where}` : "", narrowed?.params);
  return runQuery(spec, rows, { collection, labelOf: labeller(db, def) });
}

/** Rows as plain objects with field names for keys: the form a hatchling reads. */
export function readable(rows: EggRecord[], collection: Collection, labelOf: (id: string) => string, scope?: Scope): Record<string, unknown>[] {
  return rows.map((r) => {
    const out: Record<string, unknown> = { id: r.id };
    for (const f of collection.fields) {
      if (f.hidden || (scope && !scopeAllows(scope.read, collection.id, f.id))) continue;
      const v = valueOf(r, f, collection);
      out[f.id] = f.type === "select" || f.type === "multi-select" || f.type === "relation" ? { value: v, label: display(v, f, labelOf) } : v;
    }
    // A record's body is its notes, or its design. A hatchling reads it to design, or redesign, what it holds.
    if (r.body !== undefined && r.body !== null && r.body !== "" && (!scope || scopeAllows(scope.read, collection.id))) out.body = r.body;
    return out;
  });
}
