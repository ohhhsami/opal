// Each move a request makes, who made it and when, for the task board (plan/56-task-board.md). A move is written
// where the request changes (runs/requests.ts); a request older than the table shows when it was asked and its last change.
import type { BoardTask, OwnerRequest, RequestMove, RequestStatus } from "@egg/schema";
import type { Db } from "../data/db.ts";

type Row = { at: string; by: string; status: string | null; note: string | null; action: string | null; target: string | null };
/** A run ending this way leaves its open request failed, unless it was put down for new words. */
const FAILED = new Set(["failed", "over-budget", "stopped"]);

export class RequestMoves {
  private db: Db;
  constructor(db: Db) { this.db = db; }

  /** Writes a move. A status move that repeats the last one is not written again. */
  add(request: string, by: string, move: Omit<RequestMove, "at" | "by">): void {
    if (move.status && !move.action) {
      const last = this.db.get<Row>("SELECT * FROM request_moves WHERE request = ? AND action IS NULL ORDER BY id DESC LIMIT 1", request);
      if (last && last.status === move.status && (last.note ?? null) === (move.note ?? null)) return;
    }
    this.db.run("INSERT INTO request_moves (request, at, by, status, note, action, target) VALUES (?, ?, ?, ?, ?, ?, ?)",
      request, new Date().toISOString(), by, move.status ?? null, move.note ?? null, move.action ?? null, move.to ?? null);
  }

  of(r: OwnerRequest, updated: string): RequestMove[] {
    const rows = this.db.all<Row>("SELECT * FROM request_moves WHERE request = ? ORDER BY id", r.id);
    if (!rows.length) return [{ at: r.at, by: "owner", action: "asked" }, ...(updated > r.at ? [{ at: updated, by: r.status === "dropped" ? "owner" : r.hatchling, status: r.status, note: r.note }] : [])];
    const moves: RequestMove[] = rows.map((m) => ({ at: m.at, by: m.by, ...(m.status ? { status: m.status as RequestStatus, note: m.note } : {}), ...(m.action ? { action: m.action as RequestMove["action"] } : {}), ...(m.target ? { to: m.target } : {}) }));
    // A change written where no move is kept (a restart, a run that ended or was cut off) still shows, at its time.
    const last = moves.findLast((m) => m.status);
    if (updated > moves.at(-1)!.at && (last?.status !== r.status || (last.note ?? null) !== (r.note ?? null))) moves.push({ at: updated, by: r.status === "dropped" ? "owner" : r.hatchling, status: r.status, note: r.note });
    return moves;
  }

  /** Whose move it is now: the owner, Opal (`h_first`) or a helper. Null once closed. */
  pending(r: OwnerRequest, child?: OwnerRequest, stepRunner?: string): string | null {
    if (r.status === "done" || r.status === "dropped") return null;
    if (r.questions?.some((q) => !q.optional)) return "owner";
    if (r.pendingStep) {
      if (child && (child.status === "waiting" && child.note !== "Waiting for your computer" || child.questions?.some((q) => !q.optional))) return "owner";
      return child?.hatchling ?? stepRunner ?? r.hatchling;
    }
    if (r.status === "working") return r.completionCheck === "checking" ? "h_first" : r.hatchling;
    if (r.status === "waiting") return r.note === "Waiting for your computer" ? r.hatchling : "owner";
    return r.retryAt !== undefined || r.completionCheck === "pending" || r.completionCheck === "checking" ? "h_first" : "owner";
  }

  failed(r: OwnerRequest): boolean {
    if (r.status !== "open" || r.retryAt !== undefined || r.note === "carried" || !r.run) return false;
    return FAILED.has(this.db.get<{ status: string }>("SELECT status FROM runs WHERE id = ?", r.run)?.status ?? "");
  }

  task(r: OwnerRequest, updated: string, child?: OwnerRequest): BoardTask {
    const runner = r.pendingStep?.run ? this.db.get<{ hatchling: string }>("SELECT hatchling FROM runs WHERE id = ?", r.pendingStep.run)?.hatchling : undefined;
    return { ...r, updated, pending: this.pending(r, child, runner), failed: this.failed(r), moves: this.of(r, updated) };
  }
}
