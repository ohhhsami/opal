// Requests: what the owner asked for, kept until it is really done (plan/26-several-at-once.md). A run saying it is
// done is not enough: its work must have landed, or its answer come back. Anything else stays open and in view, and
// the hatchling is reminded of it, until it is done or the owner drops it. Only the owner drops one.
import { newId, type Card, type ChannelName, type OwnerRequest, type RequestStatus } from "@egg/schema";
import type { Judge } from "../judges/index.ts";
import type { Services } from "../services.ts";
import { WAITING_APP } from "./setup-work.ts";
import { changedAssignment } from "./request-consent.ts";
import { asksByWords } from "./effort.ts";
import type { StartInput } from "./runner.ts";
import { GOAL_NOTE, stuck, type Try, waitBefore } from "./goals.ts";
import { expectedResult, type ExpectedResult } from "@egg/schema";
import { verifiedFile } from "./verify-file.ts";
import { assessRequest } from "./request-outcome.ts";
import { shortTitle, type Topics } from "./topics.ts";
import { RequestMoves } from "./request-moves.ts";
import type { BoardTask } from "@egg/schema";

/** How a run ended, for the requests it carried. */
export type RunEnd = { status: string; merged: boolean; held: boolean; said: string; cancelled: boolean; report?: {channel?: ChannelName; topic?: string} };

const REVIEWABLE = new Set(["Part of it is left", "Completion unconfirmed", "Still to do", "Requested file unverified", "Requested Markdown file unverified"]);
const OPEN: RequestStatus[] = ["working", "waiting", "open"];
const NOTE = { failed: "It went wrong", stopped: "Stopped before it was done", budget: "Ran out of budget", held: "Waiting for your choice", you: "Waiting for you", data: "Some of it was not saved", none: GOAL_NOTE.none };
const tries = (raw: unknown): Try[] => (typeof raw === "string" ? JSON.parse(raw) as Try[] : []);

export class Requests {
  private s: Services;
  /** How long a goal waits before its next try. Tests make it short. */
  paceGoal: (tries: Try[]) => number = waitBefore;
  constructor(services: Services) { this.s = services; }
  private get db() { return this.s.egg.db; }
  private kept?: RequestMoves;
  /** Each move a request makes, for the task board (plan/56-task-board.md). */
  get moves(): RequestMoves { return this.kept ??= new RequestMoves(this.db); }

  /** Its name: the name of the work it became (a topic, or the task handed to a helper), else from its words. */
  private title(r: Record<string, unknown>): string {
    const topic = typeof r.topic === "string" ? this.s.runs?.topics.get(String(r.thread), r.topic) : undefined;
    return topic?.title ?? shortTitle(String(r.text));
  }

  private questions(run: string): OwnerRequest["questions"] {
    const rows = this.db.all<{ id: string; json: string; optional: number }>(`SELECT s.id, s.json, m.key LIKE 'offer:%' AS optional FROM meta m JOIN stage s ON s.kind = 'card'
      AND m.key IN ('ask:' || json_extract(s.json, '$.content.askId'), 'offer:' || json_extract(s.json, '$.content.askId'))
      WHERE (m.key LIKE 'ask:%' AND m.value = ?) OR (m.key LIKE 'offer:%' AND CASE WHEN json_valid(m.value) THEN json_extract(m.value, '$.run') END = ?)
      ORDER BY s.at, s.rowid`, run, run);
    return rows.flatMap(row => {
      const { askId, question, options, several } = (JSON.parse(row.json) as Card).content;
      return askId && question && options ? [{ card: row.id, askId, question, options, several, optional: !!row.optional }] : [];
    });
  }

  private row(r: Record<string, unknown>): OwnerRequest {
    // Older waiting parents stored the private handoff as their status. Read the current step from the ledger.
    const pendingStep = r.status === "waiting" ? this.db.get<NonNullable<OwnerRequest["pendingStep"]>>(
      "SELECT id, run, state, COALESCE(json_extract(input, '$.title'),'') AS title FROM work_steps WHERE parent=? AND state!='verified' ORDER BY rowid LIMIT 1", String(r.id)) : undefined;
    const completionCheck = r.status === "working" && r.run && this.db.meta(`checking:${r.run}`) ? "checking"
      : r.status === "open" && !r.goal && r.run && REVIEWABLE.has(String(r.note)) && this.s.egg.definition.hatchlings[String(r.hatchling)]
      ? (this.db.meta(`request-reviewed:${r.id}`) ? "unconfirmed" : "pending") : undefined;
    return { retryAt: r.status === "open" && typeof r.retry_at === "number" ? r.retry_at : undefined, completionCheck, pendingStep, ownerWords: typeof r.owner_words === "string" ? r.owner_words : undefined, questions: r.run && (r.status === "open" || r.status === "waiting" || r.status === "done") ? this.questions(String(r.run)) : undefined,
      nextStep: r.note === "Still to do" ? String(r.next_step ?? "") || undefined : undefined, queue: r.run ? this.db.meta(`run:queue:${r.run}`) : undefined, id: String(r.id), at: String(r.at), hatchling: String(r.hatchling), title: this.title(r), text: String(r.text), run: (r.run as string | null) ?? null, topic: (r.topic as string | null) ?? null, status: r.status as RequestStatus, note: pendingStep ? (pendingStep.state === "blocked" ? "Helper’s step is blocked" : "Waiting for helper") : (r.note as string | null) ?? null,
      goal: !!r.goal, tries: tries(r.tries).filter((t) => !t.owner).length, options: typeof r.options === "string" ? JSON.parse(r.options) as string[] : [], said: (r.said as string | null) || null };
  }

  /**
   * What is not done in front of the owner: the conversation open, and every helper's own conversation, as there is
   * one per helper whichever thread is open.
   */
  inView(): OwnerRequest[] {
    const marks = OPEN.map(() => "?").join(", ");
    return this.db.all<Record<string, unknown>>(`SELECT * FROM requests WHERE (thread = ? OR thread LIKE 'w.%') AND
      (status IN (${marks}) OR (status = 'done' AND run IN (
        SELECT json_extract(m.value, '$.run') FROM meta m JOIN stage s ON s.id = json_extract(m.value, '$.card')
        WHERE m.key GLOB 'offer:*' AND s.kind = 'card'
      ))) ORDER BY at`, this.s.stage.thread, ...OPEN).map((r) => this.row(r));
  }

  /**
   * The task board: everything not done, in every conversation, and what closed since `since` (all of it, newest 300,
   * with `all`), each with whose move it is and its moves (plan/56-task-board.md).
   */
  board(since: string, all = false): BoardTask[] {
    const marks = OPEN.map(() => "?").join(", ");
    const open = this.db.all<Record<string, unknown>>(`SELECT * FROM requests WHERE status IN (${marks}) ORDER BY at`, ...OPEN);
    const closed = this.db.all<Record<string, unknown>>(`SELECT * FROM requests WHERE status IN ('done', 'dropped') AND (? OR updated >= ?) ORDER BY updated DESC LIMIT 300`, all ? 1 : 0, since);
    return [...open, ...closed].map((raw) => {
      const r = this.row(raw);
      return this.moves.task(r, String(raw.updated), r.pendingStep ? this.get(r.pendingStep.id) : undefined);
    });
  }

  /** What is not done yet in a conversation, oldest first. */
  pending(thread: string, hatchling?: string): OwnerRequest[] {
    const marks = OPEN.map(() => "?").join(", ");
    return this.db.all<Record<string, unknown>>(`SELECT * FROM requests WHERE thread = ? AND status IN (${marks}) ${hatchling ? "AND hatchling = ?" : ""} ORDER BY at`, thread, ...OPEN, ...(hatchling ? [hatchling] : [])).map((r) => this.row(r));
  }

  /** Whether a run worked on something asked in this conversation. */
  ranIn(run: string, thread: string): boolean { return !!this.db.get("SELECT 1 AS x FROM requests WHERE run = ? AND thread = ?", run, thread); }

  get(id: string): OwnerRequest | undefined { const r = this.db.get<Record<string, unknown>>("SELECT * FROM requests WHERE id = ?", id); return r && this.row(r); }
  /** Work stays in its own conversation. The bell can reach every owner decision (E9, E18). */
  forPage() {
    const requests = this.inView();
    const elsewhere = this.db.all<Record<string, unknown>>(`SELECT * FROM requests WHERE thread != ? AND thread NOT LIKE 'w.%'
      AND status IN ('waiting','open') AND retry_at IS NULL ORDER BY at`, this.s.stage.thread);
    const otherDecisions = elsewhere.map(raw => this.row(raw)).filter(r =>
      !r.pendingStep && this.s.egg.definition.hatchlings[r.hatchling] && this.moves.pending(r) === "owner");
    return { requests, otherDecisions };
  }

  /** The conversation it was asked in: a thread, or a talk. */
  threadOf(id: string): string | undefined { return this.db.get<{ thread: string }>("SELECT thread FROM requests WHERE id = ?", id)?.thread; }

  tell(_thread?: string): void { this.s.egg.stream.emit({ type: "requests", ...this.forPage() }); }

  /** `by`: who moved it, the owner or a hatchling. By default the hatchling it is with; a drop is always the owner's. */
  private set(id: string, status: RequestStatus, note: string | null, run?: string | null, retryAt: number | null = null, by?: string): void {
    this.db.run(`UPDATE requests SET status = ?, note = ?, retry_at = ?, updated = ?${run !== undefined ? ", run = ?" : ""} WHERE id = ?`, status, note, retryAt, new Date().toISOString(), ...(run !== undefined ? [run] : []), id);
    const who = by ?? (status === "dropped" ? "owner" : this.db.get<{ hatchling: string }>("SELECT hatchling FROM requests WHERE id = ?", id)?.hatchling);
    if (who) this.moves.add(id, who, { status, note });
    this.tell(this.threadOf(id));
  }

  /** A crash can precede the turn classifier. Keep enough to finish opening the request in that case. */
  rememberOpening(run: string, thread: string, { asks, goal, from, again, topic, replyTo, step, intakeId }: StartInput): void {
    this.db.setMeta(`opening:${run}`, JSON.stringify({ thread, id: step ?? intakeId, classify: !!asks, goal, from, again, topic, ownerWords: replyTo?.words }));
  }

  forgetOpening(run: string): void { this.db.run("DELETE FROM meta WHERE key = ?", `opening:${run}`); }

  restoreOpenings(topics: Topics): void {
    const rows = this.db.all<{ id: string; value: string; hatchling: string; request: string; status: string; note: string | null }>(
      "SELECT r.id, m.value, r.hatchling, r.request, r.status, r.note FROM meta m JOIN runs r ON m.key = 'opening:' || r.id WHERE m.key LIKE 'opening:%'");
    for (const row of rows) this.db.transaction(() => {
      this.forgetOpening(row.id);
      if (["done", "failed", "over-budget"].includes(row.status) || (row.status === "stopped" && row.note !== "Interrupted by a restart")) return;
      const o = JSON.parse(row.value) as Pick<StartInput, "from" | "goal" | "again" | "topic"> & { thread: string; id?: string; classify: boolean; ownerWords?: string };
      if (o.classify && !asksByWords(row.request)) return;
      const topic = o.topic ?? topics.get(o.thread, row.id)?.id;
      this.opened(o.thread, row.hatchling, row.request, row.id, topic, o.again, o.from, o.goal, o.ownerWords, o.id);
    });
  }

  /**
   * A run begins for something the owner asked. Work a stopped run left for it (`carried`) comes with it, so nothing
   * the owner asked is dropped because they spoke again. A run that picks up a request names it in `again`.
   */
  opened(thread: string, hatchling: string, text: string, run: string, topic?: string, again?: string, from?: string, goal = false, ownerWords?: string, intakeId?: string): void {
    const now = new Date().toISOString();
    // Work handed to a helper takes the request with it: it is done when the helper's work is.
    // It takes the name of the work it became, so its chip and the helper's work are called the same.
    this.forgetOpening(run);
    const handing = from ? this.db.all<{ id: string; hatchling: string }>("SELECT id, hatchling FROM requests WHERE run = ? AND status = 'working'", from) : [];
    const handed = from ? Number(this.db.run("UPDATE requests SET run = ?, hatchling = ?, topic = COALESCE(?, topic), updated = ? WHERE run = ? AND status = 'working'", run, hatchling, topic ?? null, now, from).changes ?? 0) : 0;
    for (const h of handing) if (h.hatchling !== hatchling) this.moves.add(h.id, h.hatchling, { action: "handed", to: hatchling });
    const prior = again && this.get(again);
    if (again && prior) {
      if (ownerWords !== undefined && prior.ownerWords !== ownerWords) this.db.setMeta("consent-changed:" + again, "1");
      this.s.steps.retry(again, run);
      this.db.run("UPDATE requests SET hatchling = ?, topic = COALESCE(?, topic) WHERE id = ?", hatchling, topic ?? null, again);
      this.set(again, "working", null, run);
    } else if (!handed) {
      const id = intakeId ?? newId("rq");
      this.db.run("INSERT INTO requests (id, at, thread, hatchling, text, run, topic, status, note, updated, goal, owner_words, expected) VALUES (?, ?, ?, ?, ?, ?, ?, 'working', NULL, ?, ?, ?, ?)", id, now, thread, hatchling, text, run, topic ?? null, now, goal ? 1 : 0, ownerWords ?? null, expectedResult(text));
      this.moves.add(id, "owner", { action: "asked" });
      this.moves.add(id, hatchling, { status: "working", note: null });
    }
    this.db.run("UPDATE artifact_origins SET request=? WHERE run=? AND request IS NULL", this.ofRun(run) ?? null, run);
    this.takeCarried(thread, hatchling, run);
  }

  /**
   * What a run stopped for new words carried goes on in the run they started, whether or not those words are work
   * of their own: small talk is no request (runs/effort.ts), but takes on what it stopped.
   */
  takeCarried(thread: string, hatchling: string, run: string): void {
    const taken = this.db.all<{ id: string }>(`SELECT id FROM requests WHERE thread = ? AND hatchling = ? AND note = 'carried' AND status = 'open'
      AND EXISTS (SELECT 1 FROM runs WHERE id = ? AND COALESCE(source, origin, 'chat') = 'chat')`, thread, hatchling, run);
    this.db.run(`UPDATE requests SET run = ?, status = 'working', note = NULL, updated = ?
      WHERE thread = ? AND hatchling = ? AND note = 'carried' AND status = 'open'
      AND EXISTS (SELECT 1 FROM runs WHERE id = ? AND COALESCE(source, origin, 'chat') = 'chat')`, run, new Date().toISOString(), thread, hatchling, run);
    for (const t of taken) this.moves.add(t.id, hatchling, { status: "working", note: null });
    this.tell(thread);
  }

  /** The request earlier work was asked as, newest: words that come back to that work go on with it, not a new one. */
  ofTopic(thread: string, topic: string): string | undefined {
    return this.db.get<{ id: string }>("SELECT id FROM requests WHERE thread = ? AND topic = ? ORDER BY at DESC LIMIT 1", thread, topic)?.id;
  }

  /** What a run was working on, newest: where an answer to its question goes once the run itself is gone. */
  ofRun(run: string): string | undefined { return this.db.get<{ id: string }>("SELECT id FROM requests WHERE run = ? ORDER BY at DESC LIMIT 1", run)?.id; }

  /** A helper may take the task before the incoming turn has finished being classified. */
  forHandoff(run: string, thread?: string): string | undefined {
    const raw = this.db.meta(`opening:${run}`);
    const current = this.s.runs.get(run);
    if (raw && current) {
      const o = JSON.parse(raw);
      this.opened(o.thread, current.hatchling, current.request, run, o.topic, o.again, o.from, o.goal, o.ownerWords, o.id);
    } else if (!this.ofRun(run) && current?.source === "chat") {
      this.opened(thread ?? this.s.stage.thread, current.hatchling, current.request, run);
    }
    return this.ofRun(run);
  }

  /** Whether a run carries anything the owner asked. */
  carries(run: string): boolean { return !!this.db.get("SELECT 1 AS x FROM requests WHERE run = ?", run); }

  waitForSetup(id: string, run: string): boolean {
    const r = this.get(id);
    if (r?.run !== run || r.status !== "working" || r.pendingStep) return false;
    this.set(id, "waiting", WAITING_APP);
    return true;
  }

  /** The run asked the owner to let a helper join to do it: what it carried waits for that answer. */
  waitOn(run: string, note: string): string | null {
    const mine = this.db.all<{ id: string }>("SELECT id FROM requests WHERE run = ? AND status = 'working'", run);
    for (const r of mine) this.set(r.id, "waiting", note);
    return mine[0]?.id ?? null;
  }

  /** Resolve only work still owned by this handoff. A drop or a retry wins. */
  cloudResult(run: string, status: "done" | "open", note: string | null, answer?: string, resultId?: string): void {
    for (const r of this.db.all<{ id: string }>("SELECT id FROM requests WHERE run=? AND status='waiting' AND note='Waiting for your computer'", run)) {
      if (answer) this.db.run("UPDATE requests SET said=?,result_id=? WHERE id=?",answer,resultId ?? null,r.id);
      this.set(r.id, status, note);
      this.s.steps.reconcile();
    }
  }

  /** After repeated cloud attempts, the owner can answer from Work as well as the conversation (E9). */
  askDirection(id: string, question: string): void {
    if (this.get(id)?.status !== "open") return;
    this.db.run("UPDATE requests SET said=?, options=NULL, next_step=NULL WHERE id=?", question, id);
    this.set(id, "waiting", NOTE.you);
  }

  /** It is open again, with why. */
  reopen(id: string, note: string, by?: string): void { if (this.get(id)) this.set(id, "open", note, undefined, null, by); }

  /** The goal a run is trying for, if it carries one. */
  goalOf(run: string): OwnerRequest | undefined { const r = this.db.get<Record<string, unknown>>("SELECT * FROM requests WHERE run = ? AND status = 'working' AND goal = 1", run); return r && this.row(r); }
  /** Every try at a goal so far, and each time the owner asked to keep at it. */
  triesOf(id: string): Try[] { return tries(this.db.get<{ tries: string | null }>("SELECT tries FROM requests WHERE id = ?", id)?.tries); }
  private tried(id: string, t: Try): Try[] { const all = [...this.triesOf(id), t]; this.db.run("UPDATE requests SET tries = ? WHERE id = ?", JSON.stringify(all), id); return all; }

  /** The owner answers what its hatchling last asked about a request. A goal remembers the answer for every try after. */
  answered(id: string, answer: string): boolean {
    const r = this.get(id);
    if (!r || !OPEN.includes(r.status) || r.status === "working") return false;
    if (r.run) changedAssignment(this.db, r.run);
    this.moves.add(id, "owner", { action: "answered" });
    if (r.goal) this.tried(id, { end: "owner", said: "", owner: true, answer });
    return true;
  }

  /** The owner makes a request a goal, or keeps at one, rewritten or as it is. False when it is not theirs to keep at now. */
  keepAt(id: string, text?: string): boolean {
    const r = this.get(id);
    if (!r || !OPEN.includes(r.status) || r.status === "working") return false;
    const now = text?.trim();
    const revised = !!now && now !== r.text;
    this.tried(id, { end: "owner", said: "", owner: true, ...(revised ? { was: r.text } : {}) });
    this.moves.add(id, "owner", { action: "goal" });
    this.db.run("UPDATE requests SET goal = 1, options = NULL, text = ?, expected=? WHERE id = ?", revised ? now : r.text, expectedResult(revised ? now : r.text), id);
    return true;
  }

  /** A try found no way: the ways that come closest wait for the owner to pick. False when the run has no goal. */
  alternatives(run: string, options: string[]): boolean {
    const r = this.goalOf(run);
    if (!r) return false;
    this.db.run("UPDATE requests SET options = ? WHERE id = ?", JSON.stringify(options), r.id);
    return true;
  }

  /** The run is about to be stopped for new words that do not cancel it: what it carried goes to the next run. */
  carry(run: string): void {
    const put = this.db.all<{ id: string; hatchling: string }>("SELECT id, hatchling FROM requests WHERE run = ? AND status = 'working'", run);
    this.db.run("UPDATE requests SET status = 'open', note = 'carried', updated = ? WHERE run = ? AND status = 'working'", new Date().toISOString(), run);
    for (const p of put) this.moves.add(p.id, p.hatchling, { status: "open", note: "carried" });
  }

  /** The owner drops a request, or stops its work. */
  drop(id: string): boolean {
    const r = this.get(id);
    if (!r || !OPEN.includes(r.status)) return false;
    this.set(id, "dropped", null, undefined, null, "owner");
    return true;
  }

  /** Pending work for the automatic review of a conversation. */
  reminder(thread: string, hatchling: string, run: string, all = false): string {
    // Opal hands work out, so it is reminded of everything not done in the conversation, whoever has it.
    const left = this.pending(thread, all ? undefined : hatchling).filter((r) => r.run !== run && r.status !== "working");
    if (!left.length) return "";
    return `Still not done for the user in this conversation. Do not forget them: finish one when the user's words are about it, and say so when you do.\n${left.map((r) => `- "${r.text}"${r.note ? ` (${r.note.toLowerCase()})` : ""}`).join("\n")}`;
  }

  /** One verification in the original conversation, including partial reports from older versions. */
  reviewPartial(): void {
    const requests = this.inView();
    for (const r of requests) {
      if (r.completionCheck !== "pending" || !r.run) continue;
      if (r.questions?.length || this.s.runs.running(r.hatchling).length || !this.s.egg.definition.hatchlings[r.hatchling]) continue;
      const key = `request-reviewed:${r.id}`;
      if (this.db.meta(key)) continue;
      this.db.transaction(() => {
        this.db.setMeta(key, r.run!);
        if (!this.s.carryOn(r.id, undefined, undefined, true)) this.db.run("DELETE FROM meta WHERE key = ?", key);
      });
    }
  }

  private retryTimers = new Map<string, {run: string; at: number; timer: ReturnType<typeof setTimeout>}>();
  private stopping = false;

  stopGoalRetries(): void {
    this.stopping = true;
    for (const entry of this.retryTimers.values()) clearTimeout(entry.timer);
    this.retryTimers.clear();
  }

  resumeGoalRetries(): void {
    if (this.stopping) return;
    for (const row of this.db.all<{id: string; run: string; retry_at: number}>(
      "SELECT id,run,retry_at FROM requests WHERE goal=1 AND status='open' AND retry_at IS NOT NULL")) {
      const previous = this.retryTimers.get(row.id);
      if (previous?.run === row.run && previous.at === row.retry_at) continue;
      if (previous) clearTimeout(previous.timer);
      const timer = setTimeout(() => {
        this.retryTimers.delete(row.id);
        const current = this.get(row.id);
        if (current?.run === row.run && current.retryAt === row.retry_at && !current.questions?.some(q => !q.optional)) this.s.carryOn(row.id);
      }, Math.max(0, row.retry_at - Date.now()));
      this.retryTimers.set(row.id, {run: row.run, at: row.retry_at, timer: timer.unref()});
    }
  }

  private checking = new Map<string, Promise<void>>();

  private hasPendingChange(run: string): boolean {
    return !!this.db.get(`SELECT 1 FROM proposals WHERE status='waiting' AND json_extract(json,'$.run')=?
      AND json_extract(json,'$.kind') IN ('definition','conflict','data-ops')`, run);
  }

  /** A held change has a separate approval card. Once all its cards are answered, the request has a next step again. */
  private reconcileApprovals(): void {
    // Older runs could leave an open request and a separate, still-live approval card.
    for (const r of this.db.all<{id: string; run: string}>(`SELECT id,run FROM requests WHERE status='open'
      AND run IN (SELECT json_extract(json,'$.run') FROM proposals WHERE status='waiting'
        AND json_extract(json,'$.kind') IN ('definition','conflict','data-ops'))`)) this.set(r.id, "waiting", NOTE.held);
    for (const r of this.db.all<{id: string; run: string; said: string | null; runStatus: string}>(`SELECT q.id,q.run,q.said,r.status AS runStatus
      FROM requests q JOIN runs r ON r.id=q.run WHERE q.status='waiting' AND q.note=?`, NOTE.held)) {
      if (this.checking.has(r.run)) continue;
      const cards = this.db.all<{status: string}>(`SELECT status FROM proposals WHERE json_extract(json,'$.run')=?
        AND json_extract(json,'$.kind') IN ('definition','conflict','data-ops')`, r.run);
      if (cards.some(p => p.status === "waiting")) continue;
      if (!cards.length || cards.some(p => p.status !== "accepted")) {
        const declined = cards.some(p => p.status === "declined");
        this.set(r.id, "open", declined ? "You declined the change" : "Approval no longer available", undefined, null, declined ? "owner" : undefined);
        this.s.steps.reconcile();
        continue;
      }
      // Approval permits the change. Its actual result still goes through the same completion check.
      this.db.transaction(() => {
        const end: RunEnd = {status: r.runStatus, merged: false, held: false, said: r.said ?? "", cancelled: false};
        this.db.setMeta("checking:" + r.run, JSON.stringify(end));
        this.db.run("UPDATE work_steps SET state='checking' WHERE id=? AND run=? AND state='blocked'", r.id, r.run);
        this.moves.add(r.id, "owner", { action: "approved" });
        this.set(r.id, "working", null);
      });
    }
  }

  resumeChecks(judge: Judge): void {
    this.reconcileApprovals();
    for (const row of this.db.all<{key: string; value: string}>("SELECT key,value FROM meta WHERE key LIKE 'checking:%'")) {
      void this.ended(row.key.slice("checking:".length), JSON.parse(row.value) as RunEnd, judge).catch(() => undefined);
    }
  }

  ended(run: string, end: RunEnd, judge: Judge): Promise<void> {
    const pending = this.checking.get(run);
    if (pending) return pending;
    const key = "checking:" + run;
    if (!this.carries(run) && !this.db.meta(key)) return Promise.resolve();
    this.db.setMeta(key, JSON.stringify(end));
    const check = this.verify(run, end, judge)
      .then(() => { this.db.run("DELETE FROM meta WHERE key=?", key); })
      .finally(() => { this.checking.delete(run); });
    this.checking.set(run, check);
    return check;
  }

  /** A run ended. Its requests are done only when its work is really in, or its answer came back. */
  private async verify(run: string, end: RunEnd, judge: Judge): Promise<void> {
    const mine = this.db.all<Record<string, unknown>>("SELECT * FROM requests WHERE run = ? AND status = 'working'", run).map((r) => this.row(r));
    if (!mine.length) return;
    const data = !!this.db.meta(`landdata:${run}`);
    for (const r of mine) {
      const savedExpected = this.db.get<{expected: ExpectedResult}>("SELECT expected FROM requests WHERE id=?", r.id)?.expected;
      const expected = !savedExpected || savedExpected === "answer" ? expectedResult(r.text) : savedExpected;
      const fileNeeded = expected === "markdown" || expected === "file";
      const publication = this.db.meta("published:" + run);
      const save = this.s.runs.details(run)?.lastSave;
      const changed = end.merged || save && !save.undone;
      const parentId = fileNeeded && this.s.steps.get(r.id)?.parent;
      const parent = parentId ? this.get(parentId) : undefined;
      const ask = parent && ["file","markdown"].includes(expectedResult(parent.text)) ? parent.text + "\n" + r.text : r.text;
      const file = fileNeeded && end.status === "done" ? await verifiedFile(this.s, run, ask, r.hatchling, r.id) : undefined;
      const [status, note, nextStep]: [RequestStatus, string | null, string?] = end.cancelled ? ["dropped", null]
        : end.status === "stopped" && this.db.get("SELECT 1 FROM meta WHERE key LIKE 'ask:%' AND value=?", run) ? ["waiting", NOTE.you]
        : this.hasPendingChange(run) ? ["waiting", NOTE.held]
        : end.status === "stopped" ? ["open", NOTE.stopped]
        : end.status === "failed" ? ["open", this.s.runs.get(run)?.note || NOTE.failed]
        : end.status === "over-budget" ? ["open", NOTE.budget]
        : end.held ? ["waiting", NOTE.held]
        : r.goal && r.options.length ? ["waiting", GOAL_NOTE.pick]
        : data ? ["open", NOTE.data]
        : fileNeeded ? file ? ["done",null] : ["open",expected === "markdown" ? "Requested Markdown file unverified" : "Requested file unverified"]
        : await assessRequest(judge, r, end.said, this.s.runs.details(run)?.lastSave).then((outcome): [RequestStatus, string | null, string?] => {
          if (outcome.kind === "part") return ["open", outcome.nextStep ? "Still to do" : "Completion unconfirmed", outcome.nextStep];
          if (outcome.kind === "done") {
            if (expected === "publication" && !publication || expected === "change" && !changed) return ["open", "Completion unconfirmed"];
            return ["done", null];
          }
          return [outcome.kind === "you" ? "waiting" : "open", NOTE[outcome.kind]];
        });
      // The owner may have dropped or retried this request while the judge was replying.
      const current = this.get(r.id);
      if (current?.run !== run || current.status !== "working") continue;
      // What it last said stays with it, so the owner sees what it asks or why it stopped.
      if (status !== "dropped") this.db.run("UPDATE requests SET said = ?, next_step = ? WHERE id = ?", end.said.trim() || null, nextStep ?? null, r.id);
      if (status === "done" && (file || publication)) this.db.run("UPDATE requests SET result_id=? WHERE id=?", file?.id ?? publication!, r.id);
      const thread = this.threadOf(r.id);
      const destination = thread && this.s.talks.get(thread) ? { talk: thread } : { thread, here: true };
      this.db.transaction(() => {
        if (status === "done" && file) {
          this.s.stage.bubble("hatchling", file.name, { hatchling: r.hatchling, run, source: "task", ...destination, attachments: [file] });
        } else if (end.report && end.status === "done") {
          const reply = status === "done" || note === NOTE.you ? end.said : nextStep || note;
          if (reply) this.s.speak(reply, r.hatchling, run, destination.talk, end.report.topic, destination.here, end.report.channel, thread);
        } else if (fileNeeded && status === "open" && end.status === "done") {
          this.s.stage.bubble("hatchling", note ?? "The requested result is unverified.", { hatchling: r.hatchling, run, source: "task", ...destination });
        }
        if (r.goal && status === "open" && end.status !== "over-budget" && end.status !== "stopped") {
          const all = this.tried(r.id, { end: end.status === "failed" ? "failed" : (note ?? "not done").toLowerCase(), said: end.said });
          if (stuck(all)) this.set(r.id, "open", GOAL_NOTE.stuck);
          else this.set(r.id, status, note, undefined, Date.now() + this.paceGoal(all));
        } else this.set(r.id, status, note);
      });
      this.s.steps.reconcile();
      if (r.goal) this.resumeGoalRetries();
    }
  }

}
