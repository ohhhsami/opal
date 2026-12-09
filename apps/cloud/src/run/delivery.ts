// A routine has no conversation polling for its answer. Give that answer a durable local destination.
import type { Core } from "../core.ts";
import { r2Key } from "../machine/library.ts";
import { type Run } from "../store/runs.ts";
import type { Sql } from "../store/sql.ts";

export function hasOutput(sql: Sql, run: string): boolean {
  return !!sql.exec("SELECT 1 FROM inbox WHERE run = ? LIMIT 1", run)[0];
}

function needsInbox(run: Run): boolean {
  if (run.trigger === "chat" || run.trigger === "conversation") return false;
  // An older daemon identifies a conversation by the framing it adds to the task.
  return run.trigger !== "manual" || !run.task?.endsWith("Changes to the workspace go through egg-propose as always.");
}

export async function queueRoutineAnswer(core: Core, run: Run): Promise<void> {
  if (!needsInbox(run) || hasOutput(core.sql, run.id)) return;
  const answer = run.answer?.trim();
  if (!answer) return;
  const key = `replies/${run.id}.md`;
  const bytes = new TextEncoder().encode(answer);
  const title = /^Routine "([^"\n]+)"/.exec(run.task ?? "")?.[1] ?? "Helper reply";
  await core.env.WORKSPACES.put(r2Key(core.object, key), bytes, { httpMetadata: { contentType: "text/markdown" } });
  core.append({
    run: run.id, key: `reply_${run.id}`, baseCommit: null, kind: "file", risk: "auto",
    payload: { name: `${title} — ${run.at.slice(0, 10)}.md`, key, size: bytes.length, mime: "text/markdown" },
    why: "The helper returned its answer.", sources: [],
  });
}

/** Process exit and local delivery are independent. Read the receipts for this run only. */
export function localOutcome(sql: Sql, run: Run): string | null {
  if (!run.outcome?.startsWith("done")) return run.outcome;
  const rows = sql.exec<{ outcome: string | null; note: string | null }>("SELECT outcome, note FROM inbox WHERE run = ? ORDER BY seq", run.id);
  const refused = rows.find(r => r.outcome === "rejected" || r.outcome === "stale");
  if (refused) return `undelivered: ${refused.note || "Opal could not apply the result."}`;
  if (rows.some(r => r.outcome === null)) return "pending: Waiting for delivery to Opal.";
  if (rows.some(r => r.outcome === "held")) return "held: Waiting for your choice in Opal.";
  if (!rows.length && needsInbox(run)) return "undelivered: The helper sent no result to Opal.";
  return run.outcome;
}
