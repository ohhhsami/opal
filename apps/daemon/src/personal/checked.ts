// Checked tasks stay in My Tasks, ticked, until the owner clears them. Each one remembers how to undo the check.
// Design: plan/personal-workspace/README.md (What each view earns, My Tasks).
import type { PersonalRow } from "@egg/schema";
import { applyOps } from "../data/ops.ts";
import { getRecord } from "../data/records.ts";
import type { WorkspaceIndex } from "./index.ts";

export type Undo = { kind: "field"; field: string; previous: unknown } | { kind: "occurrence" } | { kind: "done" };
type Kept = { row: PersonalRow; undo: Undo; at: number };

export function previousValue(index: WorkspaceIndex, row: PersonalRow, field: string): Undo {
  return { kind: "field", field, previous: getRecord(index.db, row.source.id)?.data[field] ?? null };
}

export function keepChecked(index: WorkspaceIndex, row: PersonalRow, undo: Undo) {
  const kept: Kept = { row: { ...row, checked: true, canComplete: true }, undo, at: Date.now() };
  index.remember(row.key, "checked-task", JSON.stringify(kept));
}

/** Checked tasks, minus any whose task is open again (reopened at its source). */
export function checkedTasks(index: WorkspaceIndex, open: PersonalRow[]): PersonalRow[] {
  const live = new Set(open.map((r) => r.key));
  return index.db
    .all<{ key: string; value: string }>("SELECT key,value FROM personal_state WHERE facet='checked-task'")
    .map((r) => JSON.parse(r.value) as Kept)
    .filter((k) => !live.has(k.row.key))
    .sort((a, b) => a.at - b.at)
    .map((k) => k.row);
}

/** Unticks a kept task: its source goes back to how it was before the check. False when it is not kept. */
export function uncheck(index: WorkspaceIndex, key: string): boolean {
  const entry = index.db.get<{ value: string }>("SELECT value FROM personal_state WHERE key=? AND facet='checked-task'", key);
  if (!entry) return false;
  const { row, undo } = JSON.parse(entry.value) as Kept;
  index.db.transaction(() => {
    if (undo.kind === "field") {
      if (getRecord(index.db, row.source.id))
        applyOps(index.egg.data, {
          actor: "user",
          reason: "Untick from personal workspace",
          ops: [{ op: "record.update", id: row.source.id, set: { [undo.field]: undo.previous } }],
        });
    } else index.db.run("DELETE FROM personal_state WHERE key=? AND facet=?", key, undo.kind);
    index.db.run("DELETE FROM personal_state WHERE key=? AND facet='checked-task'", key);
  });
  return true;
}

export function clearChecked(index: WorkspaceIndex) {
  index.db.run("DELETE FROM personal_state WHERE facet='checked-task'");
}
