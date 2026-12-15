// Intake is durable before a run is started. Both the run and its reply point back to this row.
import { expectedResult, type AppBinding, type ChannelName } from "@egg/schema";
import type { Sql } from "../store/sql.ts";

export type ChatWork = { channel: ChannelName; texts: string[]; spoken: boolean; request?: string; conversation?: string };
export type DueWork = { routine: string; due: string; zone: string; task: string; scope?: string; appBindings?: AppBinding[] };
export type Work = { id: string; trigger: "chat" | "schedule" | "conversation"; payload: string; state: string; run: string | null; delivery: string | null };

export function enqueue(sql: Sql, id: string, trigger: Work["trigger"], payload: ChatWork | DueWork, reason?: string): boolean {
  return !!sql.exec("INSERT OR IGNORE INTO work_queue(id,trigger,payload,state,note,expected) VALUES(?,?,?,?,?,?) RETURNING id",
    id, trigger, JSON.stringify(payload), reason ? "skipped" : "queued", reason ?? null, expectedResult("texts" in payload ? payload.texts.join("\n") : payload.task)).length;
}
export const nextWork = (sql: Sql): Work | undefined =>
  sql.exec<Work>("SELECT * FROM work_queue WHERE state='queued' ORDER BY rowid LIMIT 1")[0];
export const workFor = (sql: Sql, run: string): Work | undefined =>
  sql.exec<Work>("SELECT * FROM work_queue WHERE run=?", run)[0];
