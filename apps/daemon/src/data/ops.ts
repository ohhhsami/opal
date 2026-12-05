// The ops endpoint: the one way in for data. A batch is atomic, validated against the definition,
// limited to the actor's scope, and journalled with before and after values.
import { type Collection, coerce, type Definition, type EggRecord, fieldOf, newId, type Op, type OpError, OpsBatch, type OpsResult, type Scope, scopeAllows } from "@egg/schema";
import type { DataCtx } from "./context.ts";
import { getRecord } from "./records.ts";
import { indexRecord } from "./search.ts";

export class OpsError extends Error {
  errors: OpError[];
  constructor(errors: OpError[]) { super(errors.map((e) => `op ${e.index}: ${e.message}`).join("; ")); this.errors = errors; }
}

type Change = { kind: "create" | "update" | "delete" | "restore"; before: EggRecord | null; after: EggRecord };

/** Checks values against the definition and stores them in the field's own form (an option name becomes its id). */
function normalise(data: Record<string, unknown>, collection: Collection, index: number, errors: OpError[], scope?: Scope): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    const field = fieldOf(collection, key);
    if (!field) { errors.push({ index, code: "unknown_field", message: `${key} is not a field of ${collection.name} (${collection.id}). Fields: ${collection.fields.map((f) => f.id).join(", ")}` }); continue; }
    if (scope && !scopeAllows(scope.write, collection.id, field.id)) { errors.push({ index, code: "out_of_scope", message: `Writing ${collection.id}.${field.id} is outside this helper's scope` }); continue; }
    if (field.type === "formula") { errors.push({ index, code: "bad_value", message: `${field.name} is computed and cannot be set` }); continue; }
    if (value === null || value === undefined || value === "") { out[key] = null; continue; }
    const c = coerce(value, field);
    if (c.attention) {
      const hint = field.options ? ` Options: ${field.options.map((o) => `${o.id} (${o.name})`).join(", ")}` : "";
      errors.push({ index, code: "bad_value", message: `${JSON.stringify(value)} does not fit ${field.name}, which is ${field.type}.${hint}` });
      continue;
    }
    out[key] = c.value;
  }
  return out;
}

function summarise(changes: Change[], def: Definition): string {
  const groups = new Map<string, number>();
  for (const c of changes) {
    const name = def.collections[c.after.collection]?.name ?? c.after.collection;
    const verb = { create: "Added", update: "Changed", delete: "Removed", restore: "Restored" }[c.kind];
    groups.set(`${verb}|${name}`, (groups.get(`${verb}|${name}`) ?? 0) + 1);
  }
  return [...groups].map(([k, n]) => { const [verb, name] = k.split("|"); return `${verb} ${n} in ${name}`; }).join(", ");
}

function persist(ctx: DataCtx, record: EggRecord): void {
  const { db } = ctx;
  db.run(
    `INSERT INTO records (id, collection, data, body, created_at, updated_at, created_by, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET collection = excluded.collection, data = excluded.data, body = excluded.body, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at`,
    record.id, record.collection, JSON.stringify(record.data), record.body === undefined ? null : JSON.stringify(record.body), record.createdAt, record.updatedAt, record.createdBy, record.deletedAt ?? null);
  const collection = ctx.definition().collections[record.collection];
  db.run("DELETE FROM links WHERE from_id = ?", record.id);
  if (!record.deletedAt) {
    for (const f of collection?.fields ?? []) {
      if (f.type !== "relation") continue;
      const ids = record.data[f.id];
      if (Array.isArray(ids)) ids.forEach((to, i) => db.run("INSERT OR IGNORE INTO links (from_id, field, to_id, position) VALUES (?, ?, ?, ?)", record.id, f.id, String(to), i));
    }
  }
  indexRecord(db, record, collection);
}

export type ApplyOptions = { scope?: Scope; summary?: string; quiet?: boolean; recordCommit?: () => void; timeline?: boolean; /** Validate only. */ dryRun?: boolean };

export function applyOps(ctx: DataCtx, input: unknown, options: ApplyOptions = {}): OpsResult {
  const parsed = OpsBatch.safeParse(input);
  if (!parsed.success) throw new OpsError(parsed.error.issues.map((i) => ({ index: Number(i.path[1] ?? 0), code: "invalid", message: `${i.path.join(".")}: ${i.message}` })));
  const batch = parsed.data;
  const def = ctx.definition();
  const now = new Date().toISOString();
  const errors: OpError[] = [];
  const working = new Map<string, EggRecord>();
  const changes: Change[] = [];
  const load = (id: string) => working.get(id) ?? getRecord(ctx.db, id);

  batch.ops.forEach((op: Op, index) => {
    const fail = (code: OpError["code"], message: string) => { errors.push({ index, code, message }); };
    if (op.op === "record.create") {
      const collection = def.collections[op.collection];
      if (!collection) return fail("unknown_collection", `No collection ${op.collection}`);
      if (options.scope && !scopeAllows(options.scope.write, collection.id) && !Object.keys(op.data).every((f) => scopeAllows(options.scope!.write, collection.id, f))) return fail("out_of_scope", `Creating in ${collection.id} is outside this helper's scope`);
      const id = op.id ?? newId("r");
      if (load(id)) return fail("invalid", `A record ${id} already exists`);
      const after: EggRecord = { id, collection: collection.id, data: normalise(op.data, collection, index, errors, options.scope), body: op.body, createdAt: now, updatedAt: now, createdBy: batch.actor, deletedAt: null };
      working.set(id, after);
      return void changes.push({ kind: "create", before: null, after });
    }
    const id = op.op === "link.set" ? op.from : op.op === "file.attach" ? op.record : op.id;
    const before = load(id);
    if (!before) return fail("unknown_record", `No record ${id}`);
    if (batch.run && ctx.db.get(`SELECT 1 FROM work_baselines b JOIN work_steps s ON s.id=b.step JOIN journal j ON j.seq>b.journal_seq
      WHERE s.run=? AND j.target=? AND j.run IS NOT ? LIMIT 1`, batch.run, id, batch.run)) return fail("invalid", `Record ${id} changed after this routine was due`);
    if (op.expectedRevision !== undefined && getRecord(ctx.db, id)?.updatedAt !== op.expectedRevision) return fail("invalid", `Record ${id} changed after it was read`);
    const collection = def.collections[before.collection];
    if (!collection) return fail("unknown_collection", `The collection of ${id} no longer exists`);
    if (options.scope && (op.op === "record.delete" || op.op === "record.restore") && !scopeAllows(options.scope.write, collection.id)) return fail("out_of_scope", `Removing from ${collection.id} is outside this helper's scope`);
    // Two edits within a millisecond still have different revisions.
    const revision = new Date(Math.max(Date.parse(now), Date.parse(before.updatedAt) + 1)).toISOString();
    let after: EggRecord;
    switch (op.op) {
      case "record.update": after = { ...before, data: { ...before.data, ...normalise(op.set, collection, index, errors, options.scope) }, body: op.body === undefined ? before.body : op.body, updatedAt: revision }; break;
      case "record.delete": after = { ...before, deletedAt: now, updatedAt: revision }; break;
      case "record.restore": after = { ...before, deletedAt: null, updatedAt: revision }; break;
      case "link.set": after = { ...before, data: { ...before.data, ...normalise({ [op.field]: op.to }, collection, index, errors, options.scope) }, updatedAt: revision }; break;
      case "file.attach": {
        const field = fieldOf(collection, op.field);
        if (!field || (field.type !== "file" && field.type !== "image")) return fail("unknown_field", `${op.field} is not a file field of ${collection.name}`);
        const list = Array.isArray(before.data[op.field]) ? (before.data[op.field] as unknown[]) : [];
        after = { ...before, data: { ...before.data, [op.field]: [...list, op.file] }, updatedAt: revision };
        break;
      }
    }
    working.set(id, after);
    changes.push({ kind: op.op === "record.delete" ? "delete" : op.op === "record.restore" ? "restore" : "update", before, after });
  });
  if (errors.length) throw new OpsError(errors);
  if (options.dryRun) return { batch: 0, seq: 0, created: changes.filter((c) => c.kind === "create").map((c) => c.after.id) };

  const summary = options.summary ?? summarise(changes, def);
  const result = ctx.db.transaction(() => {
    const batchId = ctx.db.run("INSERT INTO batches (at, actor, run, reason, summary) VALUES (?, ?, ?, ?, ?)", now, batch.actor, batch.run ?? null, batch.reason ?? null, summary).lastInsertRowid;
    let seq = 0;
    for (const c of changes) {
      seq = ctx.db.run("INSERT INTO journal (batch, at, actor, run, kind, target, before, after, definition_commit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        batchId, now, batch.actor, batch.run ?? null, c.kind, c.after.id, c.before ? JSON.stringify(c.before) : null, JSON.stringify(c.after), ctx.commit()).lastInsertRowid;
    }
    for (const record of working.values()) persist(ctx, record);
    if (options.timeline !== false) {
      ctx.db.run("INSERT INTO timeline (id, at, kind, actor, summary, reason, run, batch) VALUES (?, ?, 'data', ?, ?, ?, ?, ?)", `t_b${batchId}`, now, batch.actor, summary, batch.reason ?? null, batch.run ?? null, batchId);
    }
    options.recordCommit?.();
    return { batch: batchId, seq, created: changes.filter((c) => c.kind === "create").map((c) => c.after.id) };
  });
  if (!options.quiet) {
    ctx.stream.emit({ type: "data", batch: result.batch, actor: batch.actor, upserts: [...working.values()].filter((r) => !r.deletedAt), removed: [...working.values()].filter((r) => r.deletedAt).map((r) => r.id) });
  }
  return result;
}

/** Undo reverses a batch: every record it touched goes back to what it was before. */
export function undoBatch(ctx: DataCtx, batchId: number, actor = "user"): void {
  const rows = ctx.db.all<{ target: string; before: string | null; kind: string }>("SELECT target, before, kind FROM journal WHERE batch = ? ORDER BY seq DESC", batchId);
  if (!rows.length) return;
  const now = new Date().toISOString();
  const restored = new Map<string, EggRecord>();
  ctx.db.transaction(() => {
    for (const row of rows) {
      const current = getRecord(ctx.db, row.target);
      const before: EggRecord | null = row.before ? JSON.parse(row.before) : null;
      const next: EggRecord = before ? { ...before, updatedAt: now } : { ...(current as EggRecord), deletedAt: now, updatedAt: now };
      if (!before && !current) continue;
      persist(ctx, next);
      if (!before) ctx.db.run("DELETE FROM records WHERE id = ?", row.target);
      restored.set(row.target, next);
    }
    ctx.db.run("UPDATE batches SET undone = 1 - undone WHERE id = ?", batchId);
    ctx.db.run("UPDATE timeline SET undone = 1 WHERE batch = ?", batchId);
  });
  void actor;
  ctx.stream.emit({ type: "data", batch: batchId, actor, upserts: [...restored.values()].filter((r) => !r.deletedAt), removed: [...restored.values()].filter((r) => r.deletedAt).map((r) => r.id) });
}

/** Redo puts an undone batch back: every record it touched becomes what the batch made it. */
export function redoBatch(ctx: DataCtx, batchId: number, actor = "user"): void {
  const rows = ctx.db.all<{ target: string; after: string | null }>("SELECT target, after FROM journal WHERE batch = ? ORDER BY seq ASC", batchId);
  if (!rows.length) return;
  const now = new Date().toISOString();
  const restored = new Map<string, EggRecord>();
  ctx.db.transaction(() => {
    for (const row of rows) {
      if (!row.after) continue;
      const after: EggRecord = JSON.parse(row.after);
      const next: EggRecord = { ...after, updatedAt: now, deletedAt: after.deletedAt ? now : null };
      persist(ctx, next);
      restored.set(row.target, next);
    }
    ctx.db.run("UPDATE batches SET undone = 0 WHERE id = ?", batchId);
    ctx.db.run("UPDATE timeline SET undone = 0 WHERE batch = ?", batchId);
  });
  ctx.stream.emit({ type: "data", batch: batchId, actor, upserts: [...restored.values()].filter((r) => !r.deletedAt), removed: [...restored.values()].filter((r) => r.deletedAt).map((r) => r.id) });
}
