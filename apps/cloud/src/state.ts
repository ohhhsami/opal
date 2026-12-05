// The one-glance state the app shows for a cloud half.
import type { CloudState, Hatchling } from "@egg/schema";
import { localOutcome } from "./run/delivery.ts";
import { waitingFor } from "./store/approvals.ts";
import { ackedSeq, inboxSeq } from "./store/inbox.ts";
import { activeRun, budgetHitToday, lastRun, usage } from "./store/runs.ts";
import { getMeta, type Sql } from "./store/sql.ts";

export type MachineFacts = { running: boolean; exists: boolean; snapshotAt: string | null; workspaceBackupAt: string | null } & Pick<CloudState["machine"], "signedIn" | "thinksWith">;

/** `limited` is the owner's Budget setting: off, the half is never shown as over budget. */
export function cloudState(sql: Sql, hatchling: Hatchling, machine: MachineFacts, now: Date, limited = false): CloudState {
  const run = activeRun(sql);
  const last = lastRun(sql);
  const spent = usage(sql, now);
  return {
    hatchling: hatchling.id,
    status: statusOf(sql, run, last?.outcome ?? null, machine.running, now, limited),
    nextRun: getMeta<string | null>(sql, "nextRun"),
    lastRun: last ? { id: last.id, at: last.at, outcome: localOutcome(sql, last) ?? "done", tokens: last.tokens } : null,
    inboxSeq: inboxSeq(sql),
    ackedSeq: ackedSeq(sql),
    budget: { tokensToday: spent.tokensToday, runsToday: spent.runsToday, tokensPerRun: hatchling.budget.tokensPerRun, runsPerDay: hatchling.budget.runsPerDay },
    machine: { exists: machine.exists, snapshotAt: machine.snapshotAt, workspaceBackupAt: machine.workspaceBackupAt, ...(machine.signedIn ? { signedIn: machine.signedIn } : {}), ...(machine.thinksWith ? { thinksWith: machine.thinksWith } : {}) },
  };
}

function statusOf(sql: Sql, run: ReturnType<typeof activeRun>, lastOutcome: string | null, running: boolean, now: Date, limited: boolean): CloudState["status"] {
  if (run) {
    if (run.status === "starting") return "waking";
    return waitingFor(sql, run.id) > 0 ? "waiting-approval" : "running";
  }
  if (limited && budgetHitToday(sql, now)) return "over-budget";
  if (lastOutcome?.startsWith("error")) return "error";
  return running ? "idle" : "asleep";
}
