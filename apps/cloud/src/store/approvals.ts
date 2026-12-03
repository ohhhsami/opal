// Approval cards. "always" is remembered per hatchling. A card nobody answers expires and its run stops.
import type { Approval } from "@egg/schema";
import { ONCE_ONLY, shortId } from "@egg/schema";
import type { Sql } from "./sql.ts";

export const SCHEDULED_WAIT_MS = 15 * 60_000;
export const MANUAL_WAIT_MS = 60 * 60_000;
/** Long enough for the words of a mail a hatchling asks to send. */
export const DETAIL_MAX = 1500;

export type Decision = "once" | "always" | "deny";
type ApprovalRow = { id: string; at: string; run: string; action: string; detail: string; expires_at: string; status: Approval["status"]; remark?: string | null };

const toApproval = (r: ApprovalRow): Approval => ({ id: r.id, at: r.at, run: r.run, action: r.action, detail: r.detail, expiresAt: r.expires_at, status: r.status, ...(r.remark ? { remark: r.remark } : {}), ...(ONCE_ONLY.test(r.action) ? { onceOnly: true as const } : {}) });

export function hasRule(sql: Sql, action: string): boolean {
  return sql.exec(`SELECT 1 FROM rules WHERE action = ?`, action).length > 0;
}

/** Raises a card, or answers at once when the user already said "always" for this action. */
export function requestApproval(sql: Sql, ask: { run: string; action: string; detail: string; scheduled: boolean }, now: Date): Approval {
  const action = ask.action.trim().slice(0, 80);
  // A payment is never allowed by a rule.
  const ruled = !ONCE_ONLY.test(action) && hasRule(sql, action);
  const row: ApprovalRow = {
    id: `ap_${shortId()}`, at: now.toISOString(), run: ask.run, action, detail: ask.detail.slice(0, DETAIL_MAX),
    expires_at: new Date(now.getTime() + (ask.scheduled ? SCHEDULED_WAIT_MS : MANUAL_WAIT_MS)).toISOString(),
    status: ruled ? "always" : "waiting",
  };
  sql.exec(`INSERT INTO approvals (id, at, run, action, detail, expires_at, status) VALUES (?, ?, ?, ?, ?, ?, ?)`, row.id, row.at, row.run, row.action, row.detail, row.expires_at, row.status);
  return toApproval(row);
}

export function getApproval(sql: Sql, id: string): Approval | null {
  const row = sql.exec<ApprovalRow>(`SELECT * FROM approvals WHERE id = ?`, id)[0];
  return row ? toApproval(row) : null;
}

export function listApprovals(sql: Sql, limit = 100): Approval[] {
  return sql.exec<ApprovalRow>(`SELECT * FROM approvals ORDER BY at DESC LIMIT ?`, limit).map(toApproval);
}

/** Marks unanswered cards past their time as expired and returns them. */
export function expireApprovals(sql: Sql, now: Date): Approval[] {
  return sql.exec<ApprovalRow>(`UPDATE approvals SET status = 'expired' WHERE status = 'waiting' AND expires_at <= ? RETURNING *`, now.toISOString()).map(toApproval);
}

/** Cards left waiting by a run that ended are closed too. */
export function expireForRun(sql: Sql, run: string): void {
  sql.exec(`UPDATE approvals SET status = 'expired' WHERE status = 'waiting' AND run = ?`, run);
}

export type Decided = { ok: true; approval: Approval } | { ok: false; reason: "unknown" | "expired" | "answered" };

/** `remark` is what the owner added after the number in a chat. The run reads it with the answer. */
export function decide(sql: Sql, id: string, decision: Decision, now: Date, remark = ""): Decided {
  expireApprovals(sql, now);
  const current = getApproval(sql, id);
  if (!current) return { ok: false, reason: "unknown" };
  if (current.status === "expired") return { ok: false, reason: "expired" };
  if (current.status !== "waiting") return { ok: false, reason: "answered" };
  const added = remark.trim().slice(0, 400);
  // Once or Deny only: an Always from anywhere is taken as Once.
  if (decision === "always" && ONCE_ONLY.test(current.action)) decision = "once";
  sql.exec(`UPDATE approvals SET status = ?, remark = ? WHERE id = ?`, decision, added || null, id);
  if (decision === "always") sql.exec(`INSERT OR IGNORE INTO rules (action, at) VALUES (?, ?)`, current.action, now.toISOString());
  return { ok: true, approval: { ...current, status: decision, ...(added ? { remark: added } : {}) } };
}

export const waitingFor = (sql: Sql, run: string): number =>
  sql.exec(`SELECT 1 FROM approvals WHERE status = 'waiting' AND run = ?`, run).length;

/** Uses a yes for the one call it was raised for. False when it was used already. */
export function spend(sql: Sql, id: string, now: Date): boolean {
  return sql.exec(`INSERT INTO spent (approval, at) VALUES (?, ?) ON CONFLICT(approval) DO NOTHING RETURNING approval`, id, now.toISOString()).length > 0;
}
