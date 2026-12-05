// Find a helper's saved work by its stable identity, even after its agent session changes.
import { helperFiles } from "./artifacts.ts";
import { scopeAllows, type Hatchling } from "@egg/schema";
import { join } from "node:path";
import { stat } from "node:fs/promises";
import { fileText } from "../data/search-files.ts";
import { getRecord } from "../data/records.ts";
import { labeller, readable } from "../data/query.ts";
import type { Services } from "../services.ts";

export function savedWork(s: Services, h: Hatchling, currentRun: string, thread: string): string {
  const { db, definition } = s.egg;
  const conversations = s.talks.list().filter(t => t.members.includes(h.id));
  const files = helperFiles(s, h.id, thread);
  const cards = db.all<{ id: string; title: string; at: string }>(
    `SELECT id, at, coalesce(json_extract(json, '$.content.title'), json_extract(json, '$.topic'), json_extract(json, '$.kind')) AS title
     FROM stage WHERE kind = 'card' AND json_extract(json, '$.by') = ? ORDER BY at DESC, rowid DESC`, h.id);
  const records = db.all<{ id: string; collection: string; updated_at: string }>(
    `SELECT id, collection, updated_at FROM records WHERE deleted_at IS NULL AND
     (created_by = ? OR id IN (SELECT target FROM journal WHERE actor = ?)) ORDER BY updated_at DESC, rowid DESC`, h.id, h.id);
  const runs = db.all<{ id: string; status: string; request: string }>(
    "SELECT id, status, request FROM runs WHERE hatchling = ? AND id != ? ORDER BY started_at DESC, rowid DESC", h.id, currentRun);
  const label = labeller(db, definition);
  const sections = [
    ["Your conversations (read with thread)", conversations.map(t => `${t.id} · ${t.title || t.members.map(id => s.talks.name(id)).join(", ")} · ${t.bubbles} messages`)],
    ["Your files (read with artifact)", files.map(f => `${f.id} · ${f.at} · ${f.name}`)],
    ["Your canvas cards (read with artifact)", cards.map(c => `${c.id} · ${c.at} · ${c.title}`)],
    ["Records you worked on (read with artifact)", records.filter(r => scopeAllows(h.scope.read, r.collection)).map(r => `${r.id} · ${r.updated_at} · ${r.collection} · ${label(r.id)}`)],
    ["Your runs (read with run)", runs.map(r => `${r.id} · ${r.status} · ${r.request}`)],
    ["Your pending work here", s.runs.requests.pending(thread, h.id).filter(r => r.run !== currentRun).map(r => `${r.title} · ${r.status} · ${r.text}`)],
  ] as const;
  return [`Current conversation (read with thread): ${thread}`, ...sections.filter(([, rows]) => rows.length).map(([heading, rows]) => heading + ":\n" + rows.join("\n"))].join("\n\n");
}

export async function readArtifact(s: Services, h: Hatchling, id: string, thread = ""): Promise<string> {
  const { db, definition, dir } = s.egg;
  const card = db.get<{ json: string; thread: string }>("SELECT json, thread FROM stage WHERE id = ? AND kind = 'card'", id);
  if (card && (h.kind === "first" || JSON.parse(card.json).by === h.id || card.thread === thread || s.talks.get(card.thread)?.members.includes(h.id))) return card.json;
  const record = getRecord(db, id);
  if (record && !record.deletedAt) {
    const collection = definition.collections[record.collection];
    if (collection && (scopeAllows(h.scope.read, collection.id) || collection.fields.some(f => scopeAllows(h.scope.read, collection.id, f.id)))) {
      return JSON.stringify(readable([record], collection, labeller(db, definition), h.scope)[0]);
    }
  }
  const file = db.get<{ id: string; name: string; mime: string | null }>("SELECT id, name, mime FROM files WHERE id = ?", id);
  if (!file || (h.kind !== "first" && !helperFiles(s, h.id, thread).some(f => f.id === id)) || !/^[a-zA-Z0-9_]+$/.test(file.id)) return "No saved artifact with that ID.";
  const path = join(dir, "files", file.id);
  if (!(await stat(path).catch(() => null))?.isFile()) return "Original file unavailable.";
  const text = await fileText(path, file.name, file.mime).catch(() => "");
  return [file.name, "Original file: " + path, text].filter(Boolean).join("\n");
}
