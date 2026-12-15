// Runs and the budget. One run at a time. With Budget on, a run that would exceed it does not start, or stops.
import { getMeta, setMeta, type Sql } from "./sql.ts";

export type Budget = { tokensPerRun: number; runsPerDay: number };
export type RunStatus = "starting" | "running" | "finishing" | "done";
export type Trigger = "schedule" | "manual" | "webhook" | "chat" | "conversation";

export type Run = {
  id: string; at: string; day: string; trigger: Trigger; task: string | null; base_commit: string | null;
  status: RunStatus; outcome: string | null; tokens: number; log_offset: number; attempts: number; ended_at: string | null;
  /** The agent's last words, kept with the run so the local half can read them after another run has started. */
  answer?: string | null;
  /** The conversation the owner asked this in, as the local half names it. A sign-in yes covers it: plan/47-logins.md. */
  scope?: string | null;
};

/** Budget days are UTC days. */
export const dayOf = (now: Date): string => now.toISOString().slice(0, 10);

export function activeRun(sql: Sql): Run | null {
  return sql.exec<Run>(`SELECT * FROM runs WHERE status != 'done' ORDER BY at DESC LIMIT 1`)[0] ?? null;
}

export function getRun(sql: Sql, id: string): Run | null {
  return sql.exec<Run>(`SELECT * FROM runs WHERE id = ?`, id)[0] ?? null;
}

export function lastRun(sql: Sql): Run | null {
  return sql.exec<Run>(`SELECT * FROM runs WHERE status = 'done' ORDER BY ended_at DESC LIMIT 1`)[0] ?? null;
}

/** A run that failed before the agent spent anything (the machine did not start) does not use up the day. */
export function usage(sql: Sql, now: Date): { runsToday: number; tokensToday: number } {
  const row = sql.exec<{ n: number; t: number | null }>(
    `SELECT COUNT(*) AS n, SUM(tokens) AS t FROM runs WHERE day = ? AND NOT (status = 'done' AND tokens = 0 AND outcome LIKE 'error:%')`, dayOf(now),
  )[0]!;
  return { runsToday: row.n, tokensToday: row.t ?? 0 };
}

/** Work nobody asked for in words. Only these count against runsPerDay: the owner's own asks are never refused. */
export const unasked = (trigger: Trigger): boolean => trigger === "schedule" || trigger === "webhook";

/** Runs of routines today, by the same rule as `usage`. */
export function routineRunsToday(sql: Sql, now: Date): number {
  return sql.exec<{ n: number }>(
    `SELECT COUNT(*) AS n FROM runs WHERE day = ? AND trigger IN ('schedule', 'webhook') AND NOT (status = 'done' AND tokens = 0 AND outcome LIKE 'error:%')`, dayOf(now),
  )[0]!.n;
}

export type StartCheck = { ok: true } | { ok: false; reason: "busy" | "runs-per-day"; text: string };

/** One run at a time. A routine past runsPerDay does not start; a run the owner asked for always may. No budget, no limit. */
export function canStart(sql: Sql, budget: Budget | null, now: Date, trigger: Trigger = "schedule"): StartCheck {
  if (activeRun(sql)) return { ok: false, reason: "busy", text: "A run is already going" };
  if (!budget || !unasked(trigger)) return { ok: true };
  const runsToday = routineRunsToday(sql, now);
  if (runsToday >= budget.runsPerDay) {
    return { ok: false, reason: "runs-per-day", text: `Budget reached: ${runsToday} of ${budget.runsPerDay} routine runs today. Not started.` };
  }
  return { ok: true };
}

export function startRun(sql: Sql, run: Pick<Run, "id" | "trigger" | "task" | "base_commit" | "scope">, now: Date): void {
  sql.exec(
    `INSERT INTO runs (id, at, day, trigger, task, base_commit, status, scope) VALUES (?, ?, ?, ?, ?, ?, 'starting', ?)`,
    run.id, now.toISOString(), dayOf(now), run.trigger, run.task, run.base_commit, run.scope ?? null,
  );
  setMeta(sql, "apps.uses." + run.id, []);
}

export function setRun(sql: Sql, id: string, set: Partial<Pick<Run, "status" | "log_offset" | "attempts">>): void {
  for (const [column, value] of Object.entries(set)) sql.exec(`UPDATE runs SET ${column} = ? WHERE id = ?`, value, id);
}

export function setAnswer(sql: Sql, id: string, text: string): void {
  sql.exec(`UPDATE runs SET answer = ? WHERE id = ?`, text, id);
}

/** The work is over; saving the machine is not. The outcome is kept so a restarted object can finish the job. */
export function markFinishing(sql: Sql, id: string, outcome: string): void {
  sql.exec(`UPDATE runs SET status = 'finishing', outcome = ? WHERE id = ? AND status IN ('starting', 'running')`, outcome.slice(0, 400), id);
}

export function endRun(sql: Sql, id: string, now: Date): void {
  sql.exec(`UPDATE runs SET status = 'done', outcome = COALESCE(outcome, 'done'), ended_at = ? WHERE id = ? AND status != 'done'`, now.toISOString(), id);
}

/** What a model call may still spend. Zero or less means the run must stop. */
export function tokensLeft(sql: Sql, id: string, budget: Budget): number {
  const run = getRun(sql, id);
  return run ? budget.tokensPerRun - run.tokens : 0;
}

/** Adds spent tokens. `over` is true once the run has used its whole budget. */
export function addTokens(sql: Sql, id: string, tokens: number, budget: Budget): { tokens: number; over: boolean } {
  const row = sql.exec<{ tokens: number }>(`UPDATE runs SET tokens = tokens + ? WHERE id = ? RETURNING tokens`, Math.max(0, Math.round(tokens)), id)[0];
  const total = row?.tokens ?? 0;
  return { tokens: total, over: total >= budget.tokensPerRun };
}

export const budgetStopText = (budget: Budget, tokens: number): string =>
  `Budget reached: ${tokens} of ${budget.tokensPerRun} tokens this run. Stopped.`;

/** True for the rest of the day once the budget refused or stopped a run. */
export function markBudgetHit(sql: Sql, now: Date): void {
  setMeta(sql, "budget.hitDay", dayOf(now));
}

export const budgetHitToday = (sql: Sql, now: Date): boolean => getMeta<string>(sql, "budget.hitDay") === dayOf(now);
