// Restart recovery belongs to the daemon. It reads saved requests without asking a model to decide what to replay.
import type { Db } from "../data/db.ts";
import type { Services } from "../services.ts";
import type { StartInput } from "./runner.ts";
import { GOAL_NOTE, goalNote, stuck, type Try } from "./goals.ts";

export const INTERRUPTED = "Interrupted by a restart";
const OPEN = "Stopped before it was done";
type Context = Pick<StartInput, "appTask" | "bindings" | "appChange" | "extra" | "queue" | "title" | "make" | "part" | "attachments" | "channel" | "here" | "silent" | "memory" | "source">;
export function restartContext({ appTask, bindings, appChange, extra, queue, title, make, part, attachments, channel, here, silent, memory, source }: StartInput): string {
  return JSON.stringify({ appTask, bindings, appChange, extra, queue, title, make, part, attachments, channel, here, silent, memory, source });
}

/** The run and its requests change together. A finished run can still be waiting on its final request check. */
export function interruptOldRuns(db: Db): void {
  const now = new Date().toISOString();
  db.transaction(() => {
    db.run("UPDATE runs SET status = 'stopped', ended_at = ?, note = ? WHERE status IN ('queued','running','checking','waiting','paused')", now, INTERRUPTED);
    // A previous release could save a finished run without saving its verification handoff.
    // Recover the check from durable evidence. Never replay a completed run as interrupted work.
    db.run(`INSERT OR IGNORE INTO meta(key,value) SELECT 'checking:' || r.id,
      json_object('status',r.status,'merged',0,'held',EXISTS(SELECT 1 FROM proposals p WHERE p.status='waiting' AND json_extract(p.json,'$.run')=r.id),'said','','cancelled',0)
      FROM runs r JOIN requests q ON q.run=r.id WHERE r.status IN ('done','failed','over-budget')
      AND (q.status='working' OR (q.status='open' AND q.note=?))`, OPEN);
    db.run(`UPDATE requests SET status='working',note=NULL WHERE status='open' AND note=?
      AND EXISTS (SELECT 1 FROM runs WHERE id=requests.run AND status IN ('done','failed','over-budget'))
      AND EXISTS (SELECT 1 FROM meta WHERE key='checking:' || requests.run)`, OPEN);
    db.run("UPDATE requests SET status = 'open', note = ?, updated = ? WHERE status = 'working' AND NOT EXISTS (SELECT 1 FROM meta WHERE key = 'checking:' || requests.run)", OPEN, now);
    db.run(`UPDATE work_steps SET state='queued',run=NULL WHERE state IN ('running','checking')
      AND run IN (SELECT id FROM runs WHERE note=? AND status='stopped' AND origin IN ('schedule','message'))`, INTERRUPTED);
    // A surviving question or approval owns the next step, including cards from before restart recovery.
    db.run(`UPDATE requests SET status = 'waiting', note = 'Waiting for you' WHERE status = 'open' AND note = ?
      AND run IN (SELECT id FROM runs WHERE status = 'stopped' AND note = ?)
      AND (run IN (SELECT value FROM meta WHERE key LIKE 'ask:%')
        OR run IN (SELECT json_extract(json, '$.run') FROM proposals WHERE status = 'waiting'))`, OPEN, INTERRUPTED);
    db.run(`UPDATE requests SET note='Waiting for your choice' WHERE status='waiting' AND note='Waiting for you'
      AND run IN (SELECT id FROM runs WHERE status='stopped' AND note=?)
      AND NOT EXISTS (SELECT 1 FROM meta WHERE key LIKE 'ask:%' AND value=requests.run)
      AND EXISTS (SELECT 1 FROM proposals WHERE json_extract(json,'$.run')=requests.run
        AND json_extract(json,'$.kind') IN ('definition','conflict','data-ops'))`, INTERRUPTED);
  });
}

type Pending = { id: string; text: string; goal: number; tries: string | null; topic: string | null; thread: string };
function pending(db: Db, run: string): Pending[] {
  return db.all<Pending>("SELECT * FROM requests WHERE run = ? AND status = 'open' AND note = ? ORDER BY goal DESC, at, rowid", run, OPEN);
}

const history = (r: Pending): Try[] => [...JSON.parse(r.tries ?? "[]") as Try[], { end: "cut off by a restart", said: "" }];

/** Recheck after acquiring the slot. A second check, an owner's retry or a drop may have won meanwhile. */
export function claimInterrupted(db: Db, from: string, next: string): boolean {
  const rows = pending(db, from);
  for (const r of rows) {
    const tries = history(r);
    if (stuck(tries)) db.run("UPDATE requests SET tries = ?, note = ? WHERE id = ?", JSON.stringify(tries), GOAL_NOTE.stuck, r.id);
    else {
      db.run("UPDATE work_steps SET state='running',run=? WHERE id=?", next, r.id);
      db.run("UPDATE requests SET tries = ?, run = ?, status = 'working', note = NULL, updated = ? WHERE id = ?", JSON.stringify(tries), next, new Date().toISOString(), r.id);
    }
  }
  return !!db.get("SELECT 1 FROM requests WHERE run = ? AND status = 'working'", next);
}

export function resumeInterrupted(s: Services): void {
  const db = s.egg.db;
  const runs = db.all<{ id: string; hatchling: string; request: string; restart_context: string | null }>(`SELECT runs.* FROM runs
    WHERE status = 'stopped' AND note = ? AND EXISTS (SELECT 1 FROM requests q WHERE q.run = runs.id AND q.status = 'open' AND q.note = ?
      AND (q.thread = ? OR q.thread IN (SELECT id FROM talks)))
    ORDER BY started_at, rowid`, INTERRUPTED, OPEN, s.stage.thread);
  for (const run of runs) {
    if (!s.egg.definition.hatchlings[run.hatchling] || s.runs.running(run.hatchling).length) continue;
    const rows = pending(db, run.id);
    const r = rows[0];
    if (!r) continue;
    const talk = s.talks.get(r.thread);
    const save = s.runs.details(run.id)?.lastSave;
    const context: Context = JSON.parse(run.restart_context ?? "{}");
    const continuation = [
      `Opal restarted during run ${run.id}. Inspect the workspace and the earlier run with other_work. Continue from what is there. Check which actions already happened. If an external action cannot be verified, ask before repeating it.`,
      save && `Last confirmed save: ${save.summary}${save.undone ? " (undone)" : ""}.`,
      ...rows.filter((q) => q.text !== run.request).map((q) => `The owner asked: ${q.text}`),
      r.goal && goalNote(history(r)),
    ].filter(Boolean).join("\n");
    void s.runs.start({ ...context, source: context.source && context.source !== "chat" ? context.source : "task", hatchling: run.hatchling, origin: "chat", request: run.request, talk: talk?.id,
      here: context.here ?? (!talk && run.hatchling !== "h_first"), make: context.make ?? talk?.kind === "make",
      topic: r.topic ?? undefined, busy: "beside", effort: "high", interrupted: run.id, continuation })
      .catch((e: Error) => s.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
  }
}
