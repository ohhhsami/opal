// Approval cards. "always" is remembered per hatchling. A card nobody answers expires and its run stops.
import type { Approval } from "@egg/schema";
import { ONCE_ONLY, shortId, takesOver } from "@egg/schema";
import { getMeta, type Sql } from "./sql.ts";

export const SCHEDULED_WAIT_MS = 15 * 60_000;
export const MANUAL_WAIT_MS = 60 * 60_000;
/** Long enough for the words of a mail a hatchling asks to send. */
export const DETAIL_MAX = 1500;

export type Decision = "once" | "always" | "deny";
type ApprovalRow = { id: string; at: string; run: string; action: string; detail: string; expires_at: string; status: Approval["status"]; remark?: string | null };

/** No Always, and no rule: a payment, a sign-in, a screen to take over. */
const noRule = (action: string): boolean => ONCE_ONLY.test(action) || takesOver({ action });

const toApproval = (r: ApprovalRow): Approval => ({ id: r.id, at: r.at, run: r.run, action: r.action, detail: r.detail, expiresAt: r.expires_at, status: r.status, ...(r.remark ? { remark: r.remark } : {}), ...(ONCE_ONLY.test(r.action) ? { onceOnly: true as const } : {}) });

export function hasRule(sql: Sql, action: string): boolean {
  return sql.exec(`SELECT 1 FROM rules WHERE action = ?`, action).length > 0;
}

/** Raises a card, or answers at once when the user already said "always" for this action. */
export function requestApproval(sql: Sql, ask: { run: string; action: string; detail: string; scheduled: boolean; allowed?: boolean }, now: Date): Approval {
  const action = ask.action.trim().slice(0, 80);
  // A payment is never allowed by a rule, and nor is a screen to take over: the owner has to do that each time.
  const ruled = !noRule(action) && (ask.allowed === true || hasRule(sql, action));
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
  if (decision === "always" && noRule(current.action)) decision = "once";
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

/** Gives a yes back when the call it was used for did nothing at all, so the owner is not asked twice for it. */
export function unspend(sql: Sql, id: string): void {
  sql.exec(`DELETE FROM spent WHERE approval = ?`, id);
}

/** A yes of this run to this exact action that has not been used: the newest. */
export function standingYes(sql: Sql, run: string, action: string): string | null {
  return sql.exec<{ id: string }>(`SELECT id FROM approvals WHERE run = ? AND action = ? AND status = 'once' AND id NOT IN (SELECT approval FROM spent) ORDER BY at DESC LIMIT 1`, run, action.trim().slice(0, 80))[0]?.id ?? null;
}

/** The newest yes of this run to this exact action, used or not. */
export function lastYes(sql: Sql, run: string, action: string): string | null {
  return sql.exec<{ id: string }>(`SELECT id FROM approvals WHERE run = ? AND action = ? AND status = 'once' ORDER BY at DESC, rowid DESC LIMIT 1`, run, action.trim().slice(0, 80))[0]?.id ?? null;
}

/** Retire only legacy access prompts. Reads stored a JSON tuple, writes a hash, and
 * manual approvals have no binding. An unanswered prompt never becomes a yes. */
export function retireAccessApprovals(sql: Sql): void {
  for (const { id } of sql.exec<{ id: string }>("SELECT id FROM approvals WHERE status='waiting'")) {
    const binding = getMeta<string>(sql, "apps.approval." + id);
    if ((typeof binding === "string" && binding.startsWith("[")) || getMeta(sql, "logins.version." + id))
      sql.exec("UPDATE approvals SET status='expired' WHERE id=?", id);
  }
}

/** A retry of an old prompt must never open the account now in Apps. */
export function legacyAccessError(sql: Sql, run: string, id: string): string {
  const card = getApproval(sql, id);
  if (card?.run === run && card.status === "deny") return `denied${card.remark ? `\nThe owner added: ${card.remark}` : ""}`;
  return "That earlier access request has ended. Check the current connection in Apps.";
}
