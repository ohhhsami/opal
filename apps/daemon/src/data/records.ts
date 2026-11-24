// Reading records. Stored values are raw; conversion to the current field type happens when read.
import type { EggRecord } from "@egg/schema";
import type { Db } from "./db.ts";

type Row = { id: string; collection: string; data: string; body: string | null; created_at: string; updated_at: string; created_by: string; deleted_at: string | null };

export const toRecord = (r: Row): EggRecord => ({
  id: r.id, collection: r.collection, data: JSON.parse(r.data), body: r.body ? JSON.parse(r.body) : undefined,
  createdAt: r.created_at, updatedAt: r.updated_at, createdBy: r.created_by, deletedAt: r.deleted_at,
});

export const getRecord = (db: Db, id: string): EggRecord | undefined => {
  const row = db.get<Row>("SELECT * FROM records WHERE id = ?", id);
  return row && toRecord(row);
};

export const recordsOf = (db: Db, collection: string, where = "", params: (string | number)[] = []): EggRecord[] =>
  db.all<Row>(`SELECT * FROM records WHERE collection = ? AND deleted_at IS NULL ${where} ORDER BY created_at, id`, collection, ...params).map(toRecord);

export const allRecords = (db: Db): EggRecord[] => db.all<Row>("SELECT * FROM records WHERE deleted_at IS NULL ORDER BY created_at, id").map(toRecord);

export const backlinks = (db: Db, id: string): { from: string; field: string }[] =>
  db.all<{ from_id: string; field: string }>("SELECT from_id, field FROM links WHERE to_id = ?", id).map((r) => ({ from: r.from_id, field: r.field }));
