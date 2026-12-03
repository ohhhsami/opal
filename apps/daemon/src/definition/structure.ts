// Fixing fields: preview first, then one change to definition and data together, undone in one step.
import { type Collection, coerce, display, type EggRecord, type Field, fieldOf, guessSeparator, migrateData, type Migration, MigrationFile, newId, type Op, planStructure, serialise, slug, StructureAction, type StructurePlan, toText } from "@egg/schema";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { applyOps, redoBatch, undoBatch } from "../data/ops.ts";
import { recordsOf } from "../data/records.ts";
import type { Egg } from "../egg.ts";

export type StructurePreview = {
  summary: string;
  destructive: boolean;
  columns: { before: string[]; after: string[] };
  rows: { id: string; before: string[]; after: string[]; attention?: boolean }[];
  suggestion?: { separator?: string };
};

function distinct(egg: Egg, collection: string, field: string): string[] {
  const seen = new Map<string, number>();
  for (const r of recordsOf(egg.db, collection)) { const t = toText(r.data[field]).trim(); if (t) seen.set(t, (seen.get(t) ?? 0) + 1); }
  return [...seen].sort((a, b) => b[1] - a[1]).map(([v]) => v);
}

function plan(egg: Egg, input: unknown): { action: StructureAction; plan: StructurePlan } {
  const action = StructureAction.parse(input);
  const context: { distinct?: string[]; newRecordIds?: string[] } = {};
  if (action.action === "toOptions") context.distinct = distinct(egg, action.collection, action.field);
  if (action.action === "toCollection") context.newRecordIds = (fieldOf(egg.definition.collections[action.collection]!, action.field)?.options ?? []).map(() => newId("r"));
  return { action, plan: planStructure(egg.definition, action, context) };
}

/** A few real rows, before and after. Nothing changes until the user accepts. */
export function previewStructure(egg: Egg, input: unknown): StructurePreview {
  const { action, plan: p } = plan(egg, input);
  if (action.action === "mergeCollections") return { summary: p.summary, destructive: true, columns: { before: [], after: [] }, rows: [] };
  const before = egg.definition.collections[action.collection]!;
  const after = p.collections.find((c) => c.id === before.id) ?? before;
  const involved: string[] = "fields" in action ? action.fields : "field" in action ? [action.field] : [];
  const added = after.fields.filter((f) => !before.fields.some((b) => b.id === f.id) || involved.includes(f.id) && !f.hidden);
  const beforeFields = involved.map((id) => fieldOf(before, id)).filter((f): f is Field => !!f);
  const sample = recordsOf(egg.db, before.id).filter((r) => involved.length === 0 || involved.some((id) => toText(r.data[id]))).slice(0, 5);
  const values = sample.map((r) => toText(r.data[involved[0] ?? ""]));
  const rows = sample.map((r) => {
    const data = { ...r.data, ...(p.migration ? migrateData(p.migration, r.data) ?? {} : {}) };
    const afterCells = added.map((f) => display(data[f.id], f, (id) => (p.migration?.kind === "select-to-relation" ? p.migration.records.find((x) => x.record === id)?.name ?? id : id)));
    const attention = added.some((f) => coerce(data[f.id], f).attention);
    return { id: r.id, before: beforeFields.map((f) => display(r.data[f.id], f)), after: afterCells, ...(attention ? { attention: true } : {}) };
  });
  return {
    summary: p.summary, destructive: p.destructive,
    columns: { before: beforeFields.map((f) => f.name), after: added.map((f) => f.name) }, rows,
    suggestion: action.action === "split" ? { separator: guessSeparator(values) } : undefined,
  };
}

function migrationOps(egg: Egg, migration: Migration): Op[] {
  const ops: Op[] = [];
  if (migration.kind === "select-to-relation") for (const r of migration.records) ops.push({ op: "record.create", collection: migration.to, id: r.record, data: { [migration.title]: r.name } });
  if (migration.kind === "merge-collections") {
    for (const r of recordsOf(egg.db, migration.from)) {
      ops.push({ op: "record.create", collection: migration.into, data: migrateData(migration, r.data) ?? {}, body: r.body });
      ops.push({ op: "record.delete", id: r.id });
    }
    return ops;
  }
  for (const r of recordsOf(egg.db, migration.collection) as EggRecord[]) {
    const set = migrateData(migration, r.data);
    if (set && Object.keys(set).length) ops.push({ op: "record.update", id: r.id, set });
  }
  return ops;
}

/** Applies the data side of a migration once, after a snapshot of the database file. */
export async function runMigration(egg: Egg, id: string, migration: Migration, actor: string, summary: string): Promise<number | null> {
  if (egg.db.get("SELECT 1 FROM migrations_applied WHERE id = ?", id)) return null;
  const ops = migrationOps(egg, migration);
  // A copy of the database only when something is about to change in it.
  if (ops.length) {
    mkdirSync(join(egg.dir, "data", "snapshots"), { recursive: true });
    await egg.db.snapshot(join(egg.dir, "data", "snapshots", `${Date.now()}-${id}.sqlite`));
  }
  const batch = ops.length ? applyOps(egg.data, { actor, reason: summary, ops }, { timeline: false, summary }).batch : null;
  egg.db.run("INSERT INTO migrations_applied (id, at, batch) VALUES (?, ?, ?)", id, new Date().toISOString(), batch);
  return batch;
}

/** Migration files a hatchling wrote reach main only after the user accepts them. Then they run here, once. */
export async function applyPendingMigrations(egg: Egg): Promise<void> {
  for (const [id, raw] of Object.entries(egg.definition.migrations).sort()) {
    const file = MigrationFile.safeParse(raw);
    if (!file.success) continue;
    // One that cannot be applied is said, and does not keep the others, or what was just built, from landing.
    try { await runMigration(egg, id, file.data.migration, "egg", file.data.why ?? "Migration"); }
    catch (e) { egg.stream.emit({ type: "notice", text: `A data change could not be applied: ${(e as Error).message.slice(0, 120)}` }); }
  }
}

export async function applyStructure(egg: Egg, input: unknown, actor = "user"): Promise<{ timeline: string; summary: string }> {
  const { plan: p } = plan(egg, input);
  const n = String(Object.keys(egg.definition.migrations).length + 1).padStart(4, "0");
  const migrationId = `${n}-${slug(p.summary)}`;
  const changes = [
    ...p.collections.map((c: Collection) => ({ path: `collections/${c.id}.json`, content: serialise(c) })),
    ...p.views.map((v) => ({ path: `views/${v.id}.json`, content: serialise(v) })),
    ...(p.migration ? [{ path: `migrations/${migrationId}.json`, content: serialise({ id: migrationId, why: p.summary, migration: p.migration }) }] : []),
  ];
  // Earlier edits get their own commit first, so undoing this change undoes this change and nothing else.
  await egg.store.flush();
  await egg.store.userEdit(changes, p.summary, "user");
  const commit = await egg.store.flush();
  const batch = p.migration ? await runMigration(egg, migrationId, p.migration, actor, p.summary) : null;
  const id = newId("r").replace("r_", "t_s");
  // One timeline entry for the whole change, so one undo reverses definition and data together.
  if (commit) egg.db.run("DELETE FROM timeline WHERE commit_id = ?", commit);
  egg.db.run("INSERT INTO timeline (id, at, kind, actor, summary, batch, commit_id) VALUES (?, ?, 'structure', ?, ?, ?, ?)", id, new Date().toISOString(), actor, p.summary, batch, commit);
  return { timeline: id, summary: p.summary };
}

export type TimelineRow = { id: string; at: string; kind: "data" | "definition" | "structure"; actor: string; summary: string; reason: string | null; run: string | null; batch: number | null; commit_id: string | null; undo_commit: string | null; undone: number };

/** One timeline that merges both histories by time: what changed, who did it, and why. */
export function timeline(egg: Egg, limit = 100): TimelineRow[] {
  return egg.db.all<TimelineRow>("SELECT * FROM timeline ORDER BY at DESC, rowid DESC LIMIT ?", limit);
}

/** Undo in one step: a revert commit for the definition, a reversed batch for the data, or both. */
export async function undoEntry(egg: Egg, id: string): Promise<void> {
  const row = egg.db.get<TimelineRow>("SELECT * FROM timeline WHERE id = ?", id);
  if (!row) throw new Error("No such change");
  if (row.undone) throw new Error("Already undone");
  // The definition first, as redo does: if it refuses (later changes build on it, its commit is gone) the data
  // has not moved, and the change is not left half undone with no way on or back.
  if (row.commit_id) await egg.gate.revert(row.commit_id);
  if (row.batch !== null) undoBatch(egg.data, row.batch);
  // Only this change's own migration: one that touched no rows has no batch, and neither do many others.
  if (row.commit_id && row.kind === "structure" && row.batch !== null) egg.db.run("DELETE FROM migrations_applied WHERE batch = ?", row.batch);
  egg.db.run("UPDATE timeline SET undone = 1 WHERE id = ?", id);
  egg.stream.emit({ type: "notice", text: "Undone" });
}

/** Redo in one step: what an undo took away comes back, definition and data together. */
export async function redoEntry(egg: Egg, id: string): Promise<void> {
  const row = egg.db.get<TimelineRow>("SELECT * FROM timeline WHERE id = ?", id);
  if (!row) throw new Error("No such change");
  if (!row.undone) throw new Error("Not undone");
  if (row.commit_id && !row.undo_commit) throw new Error("This one was undone before redo existed");
  // The definition first: if later changes are in the way it refuses, and the data has not moved.
  if (row.commit_id) await egg.gate.revert(row.undo_commit!, "user", true);
  if (row.batch !== null) {
    redoBatch(egg.data, row.batch);
  }
  // The migration file is back with the definition. Its values are back too, so it must not run a second time.
  if (row.kind === "structure") for (const m of Object.keys(egg.definition.migrations)) egg.db.run("INSERT OR IGNORE INTO migrations_applied (id, at, batch) VALUES (?, ?, ?)", m, new Date().toISOString(), row.batch);
  egg.db.run("UPDATE timeline SET undone = 0 WHERE id = ?", id);
  egg.stream.emit({ type: "notice", text: "Redone" });
}
