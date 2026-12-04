// Run history shows the diagnostic and the most recent save that Opal could verify for this run.
import type { Run, RunDetails } from "@egg/schema";
import type { Db } from "../data/db.ts";

export function readRunDetails(db: Db, run: Run): RunDetails {
  const failure = run.status === "failed" ? db.get<{ error: string }>(`
    SELECT json_extract(json, '$.error') AS error FROM signals
    WHERE kind = 'run-failed' AND subject = ? AND json_extract(json, '$.run') = ?
      AND json_type(json, '$.error') = 'text'
    ORDER BY id DESC LIMIT 1
  `, run.hatchling, run.id)?.error : undefined;

  // The timeline receipt is written when a batch commits or a definition lands. Row order also distinguishes saves
  // made in the same millisecond. Staged changes and waiting approvals have no receipt.
  const save = db.get<{ at: string; summary: string; reason: string | null; undone: number }>(`
    SELECT at, summary, reason, undone FROM timeline
    WHERE run = ? AND ((kind = 'data' AND batch IS NOT NULL) OR (kind = 'definition' AND commit_id IS NOT NULL))
    ORDER BY rowid DESC LIMIT 1
  `, run.id);

  return {
    failure: failure?.trim() ? failure : null,
    note: run.note ?? null,
    lastSave: save ? { ...save, undone: !!save.undone } : null,
  };
}
