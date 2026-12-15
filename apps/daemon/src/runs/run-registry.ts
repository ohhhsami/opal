// Live runs, their history, and the controls shared by the stage and the runner.
import type { ChatSource, Hatchling, Op, Run, RunDetails, RunEvent, RunStatus, WorkItem } from "@egg/schema";
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { applyOps, OpsError } from "../data/ops.ts";
import type { Services } from "../services.ts";
import type { Outcome, StartInput } from "./runner.ts";
import { recordGameActivity, recordGameStep, type GameActivity } from "./game-progress.ts";
import { readRunDetails } from "./run-details.ts";
import { type AccessEvent, type RunLog, runLog } from "./run-log.ts";
import { changedAssignment } from "./request-consent.ts";
import { Requests, type RunEnd } from "./requests.ts";
import { shortTitle, Topics } from "./topics.ts";
import { interruptOldRuns, INTERRUPTED } from "./recovery.ts";

/** Identity is shared by all runs answering one human turn, including work handed to a helper. */
export type DialogueTurn = { id?: string; thread: string; words?: string; hosted?: boolean };
export function sameTurn(a?: DialogueTurn, b?: DialogueTurn): boolean {
  return a === b || (!!a?.id && a.id === b?.id && a.thread === b.thread);
}
/** `slot` is the folder the run works in: the hatchling's own, or one beside it. `leg` ends the agent's present stretch, `hold` is what a put-down run waits for. `steer` holds what the user said for it meanwhile. `memory` is the key of its session. `work` is the memory a helper keeps of a conversation's work, while this run is on it. `topic` is the lasting work it does beside the hatchling's own, `title` its name, `line` what it does now. */
export type Active = { gameActivity?: GameActivity; source: ChatSource; replyTo?: DialogueTurn; voiceTurn?: string; conversational?: boolean; run: string; hatchling: string; request: string; slot: string; abort: AbortController; leg: AbortController | null; retarget?: boolean; hold: Promise<string> | null; steer: string[]; memory?: string; work?: string; thread: string; cancelled?: boolean; topic?: string; title: string; named: boolean; line: string | null; done: Promise<Outcome>; kept?: string; closed?: boolean; make?: boolean };

export const OWNER_ASKED: StartInput["origin"][] = ["chat", "action", "computer", "growth"];

export class RunRegistry {
  private latest = new Map<string, DialogueTurn>();
  beginTurn(thread: string, words?: string, hosted = false): DialogueTurn {
    const turn = { id: crypto.randomUUID(), thread, words, ...(hosted ? { hosted } : {}) };
    this.latest.set(thread, turn);
    return turn;
  }
  currentTurn(thread: string) { return this.latest.get(thread); }
  replyTo(id: string) { return this.active.get(id)?.replyTo; }
  stale(turn: DialogueTurn) { return !sameTurn(turn, this.currentTurn(turn.thread)); }
  private delivery(id: string): ChatSource | undefined {
    const a = this.active.get(id);
    if (!a) return undefined;
    if (a.source === "chat" && !sameTurn(a.replyTo, this.currentTurn(a.replyTo?.thread ?? a.thread))) return "task";
    return a.source;
  }
  protected active = new Map<string, Active>();
  readonly topics: Topics;
  readonly requests: Requests;
  protected closing = false;
  protected s: Services;
  constructor(services: Services) {
    this.s = services;
    services.stage.liveSource = id => this.delivery(id);
    this.topics = new Topics(services.egg);
    this.requests = new Requests(services);
    services.egg.db.transaction(() => {
      this.requests.restoreOpenings(this.topics);
      interruptOldRuns(services.egg.db);
    });
  }

  gameActivity(run: string): GameActivity | undefined { return this.active.get(run)?.gameActivity; }

  gameStep(run: string, step: string): void {
    const activity = this.gameActivity(run);
    if (activity) recordGameStep(activity, step);
  }

  get(id: string): Run | undefined {
    const r = this.s.egg.db.get<Record<string, string | number | null>>("SELECT * FROM runs WHERE id = ?", id);
    return r && { queue: this.s.egg.db.meta(`run:queue:${id}`), title: this.s.egg.db.meta(`run:title:${id}`) ?? shortTitle(String(r.request)), source: (r.source ?? r.origin ?? "chat") as Run["source"], id: String(r.id), hatchling: String(r.hatchling), request: String(r.request), status: r.status as RunStatus, startedAt: String(r.started_at), endedAt: r.ended_at as string | null, commit: r.commit_id as string | null, tokens: Number(r.tokens), note: r.note as string | null, session: r.session as string | null };
  }

  list(limit = 50, hatchling?: string): Run[] {
    const db = this.s.egg.db;
    const rows = hatchling === undefined
      ? db.all<{ id: string }>("SELECT id FROM runs ORDER BY started_at DESC, rowid DESC LIMIT ?", limit)
      : db.all<{ id: string }>("SELECT id FROM runs WHERE hatchling = ? ORDER BY started_at DESC, rowid DESC LIMIT ?", hatchling, limit);
    return rows.map(({ id }) => {
      const run = this.get(id)!;
      if (run.status !== "done") return run;
      const unfinished = db.get<NonNullable<Run["unfinished"]>>(
        "SELECT status, note, said FROM requests WHERE run=? AND status IN ('waiting','open') ORDER BY updated DESC LIMIT 1", id);
      return unfinished ? { ...run, unfinished } : run;
    });
  }

  /** Runs today of work nobody asked for in words. A run from before origins were kept counts too. */
  runsToday(hatchling: string): number {
    const day = new Date().toISOString().slice(0, 10);
    const owners = OWNER_ASKED.map((o) => `'${o}'`).join(", ");
    return this.s.egg.db.get<{ n: number }>(`SELECT
      (SELECT count(*) FROM runs WHERE hatchling=? AND substr(started_at,1,10)=? AND status!='over-budget' AND (origin IS NULL OR origin NOT IN (${owners}))) +
      (SELECT count(*) FROM evolution_trials WHERE helper=? AND substr(at,1,10)=?) AS n`, hatchling, day, hatchling, day)?.n ?? 0;
  }

  details(id: string): RunDetails | undefined {
    const run = this.get(id);
    return run && readRunDetails(this.s.egg.db, run);
  }

  /** Resolves once a run in flight has ended, its build landed or not. At once for a run already over. */
  protected async waitForSlot(hatchling: string, waitMs: number): Promise<boolean> {
    const until = Date.now() + waitMs;
    for (let list = this.of(hatchling); list.length; list = this.of(hatchling)) {
      const left = until - Date.now();
      if (left <= 0) return false;
      await Promise.race([...list.map((a) => a.done.catch(() => undefined)), new Promise((r) => setTimeout(r, left))]);
    }
    return true;
  }

  async ended(id: string): Promise<void> { await this.active.get(id)?.done.catch(() => undefined); }
  inFlight(id: string): boolean { return this.active.has(id); }
  /** Whether any run in flight belongs to a conversation, whichever hatchling has it. */
  busyIn(thread: string): boolean { return [...this.active.values()].some((a) => a.thread === thread); }
  /** The run in flight in a conversation, whichever hatchling has it. */
  runIn(thread: string): string | undefined { return [...this.active.values()].find((a) => a.thread === thread)?.run; }
  /** Whether a run in flight makes something apart (`makes.ts`): no new turn of the hatchling's is weighed against it. */
  dialogueWork(hatchling: string, thread: string): Run[] {
    return this.running(hatchling).filter(r => {
      const a = this.active.get(r.id);
      return a?.source === "chat" && !a.make && a.thread === thread;
    });
  }

  /** Current work the owner can ask about from this conversation, including delegated jobs. */
  conversationWork(thread: string) {
    return [...this.active.values()].filter(a => a.thread === thread && !a.closed && !a.make && (a.source === "chat" || a.source === "approval"))
      .slice(-6).map(a => ({
        helper: this.s.talks.name(a.hatchling), task: a.title, status: this.get(a.run)?.status, activity: a.line,
      }));
  }

  protected of(hatchling: string): Active[] { return [...this.active.values()].filter((a) => a.hatchling === hatchling); }
  /** Every run in flight, a hatchling's own before the ones beside it. */
  running(hatchling?: string): Run[] {
    return [...this.active.values()].filter((a) => !hatchling || a.hatchling === hatchling).sort((a, b) => Number(a.slot !== a.hatchling) - Number(b.slot !== b.hatchling)).map((a) => this.get(a.run)!).filter(Boolean);
  }
  /** A hatchling's own run: the one a new turn is weighed against. */
  front(hatchling: string): Run | undefined { const a = this.of(hatchling).find((x) => x.slot === hatchling); return a && this.get(a.run); }
  /** True while a hatchling's own run is put down for a newer turn. */
  putDown(hatchling: string): boolean { return this.of(hatchling).some((a) => a.slot === hatchling && !!a.hold); }

  setStatus(id: string, status: RunStatus, note?: string, check?: RunEnd): void {
    const run = this.get(id);
    if (!run) return;
    const ended = ["done", "failed", "stopped", "over-budget"].includes(status) ? new Date().toISOString() : null;
    // A run that has ended stays ended: a question it asked can resolve after it, even while the run is closing.
    if (!ended && (!this.active.has(id) || run.endedAt)) return;
    const nextNote = status === "stopped" && this.closing && !this.active.get(id)?.cancelled ? INTERRUPTED : note ?? (ended ? null : run.note ?? null);
    this.s.egg.db.transaction(() => {
      this.s.egg.db.run("UPDATE runs SET status = ?, note = ?, ended_at = COALESCE(?, ended_at) WHERE id = ?", status, nextNote, ended, id);
      if (check && this.requests.carries(id)) this.s.egg.db.setMeta(`checking:${id}`, JSON.stringify(check));
    });
    this.event(run, { type: "status", status, note: nextNote ?? undefined });
    if (check && this.requests.carries(id)) this.requests.tell();
  }

  private seq = new Map<string, number>();
  /** The talk each run in flight belongs to, so a summary mark lands in it. */
  protected talkOf = new Map<string, string>();
  protected event(run: Run, event: RunEvent | AccessEvent): void {
    const n = (this.seq.get(run.id) ?? 0) + 1;
    this.seq.set(run.id, n);
    const file = join(this.s.egg.dir, "runs", run.id, "events.jsonl");
    try { mkdirSync(dirname(file), { recursive: true }); appendFileSync(file, JSON.stringify({ seq: n, at: new Date().toISOString(), ...event }) + "\n"); } catch { /* the log is best effort */ }
    if (event.type === "app_check") return;
    // Kept at once: a restart mid-run continues in this conversation (recovery.ts), not only from its last finished turn.
    if (event.type === "session") { this.s.egg.db.run("UPDATE runs SET session = ? WHERE id = ?", event.id, run.id); return; }
    const a = this.active.get(run.id);
    if (a?.make && a.thread.startsWith("m.g")) {
      a.gameActivity ??= { previous: [], current: "" };
      recordGameActivity(a.gameActivity, event);
    }
    this.s.egg.stream.emit({ type: "run", run: run.id, thread: a?.thread, source: this.delivery(run.id) ?? run.source, hatchling: run.hatchling, event, ...(a?.replyTo?.hosted ? { hosted: true } : {}), ...(a?.voiceTurn ? { voiceTurn: a.voiceTurn, conversational: a.conversational === true } : {}), ...(a && a.slot !== a.hatchling ? { beside: true } : {}) });
    if (event.type === "tool_use") this.s.egg.stream.emit({ type: "activity", run: run.id, hatchling: run.hatchling, line: event.label });
    if (a && (event.type === "status" || (event.type === "tool_use" && event.label !== a.line))) { if (event.type === "tool_use") a.line = event.label; this.work(run.hatchling); }
    if (event.type === "compacted") this.s.stage.compacted(run.hatchling, this.talkOf.get(run.id), run.id);
  }

  async shutdown(): Promise<void> {
    this.closing = true;
    this.s.stage.suspendAsks();
    await Promise.all([...new Set(this.running().map((r) => r.hatchling))].map((h) => this.stop(h)));
  }

  private abort(a: Active, cancel: boolean): void {
    if (cancel) {
      a.cancelled = true;
      this.requests.forgetOpening(a.run);
      this.s.egg.db.run("UPDATE requests SET status = 'dropped', note = NULL, updated = ? WHERE run = ? AND status = 'working'", new Date().toISOString(), a.run);
      this.requests.tell(a.thread);
    }
    a.abort.abort();
    this.s.stage.dropAsks(a.run);
  }

  /**
   * Stops a hatchling's runs, or only its own one, and resolves once they have really stopped. `cancel`: the owner
   * stopped it, so what it was asked is dropped. Otherwise (a restart, a merge of hatchlings) it stays to do.
   */
  async stop(hatchling: string, which: "all" | "front" | "own" = "all", cancel = false): Promise<boolean> {
    // "own": everything but what it makes apart (makes.ts), which the owner stops on its own.
    const list = this.of(hatchling).filter((a) => which === "all" || (which === "own" ? !a.make : a.slot === hatchling));
    if (!list.length) return false;
    for (const a of list) this.abort(a, cancel);
    await Promise.all(list.map((a) => a.done.catch(() => undefined)));
    return true;
  }

  /**
   * More words for a run in flight, from the user, without ending it. A run waiting on a question takes them as its
   * answer. Otherwise its present stretch ends and the agent goes on in the same memory and folder with them.
   * False when the run is gone or is landing its work.
   */
  steer(id: string, words: string, note = "", voiceTurn?: string, replyTo?: DialogueTurn): boolean {
    const a = this.active.get(id);
    const status = this.get(id)?.status;
    // A run landing its work has nothing left to steer: the words wait for it to end.
    // Nor has one that has ended and is only putting its folder away: nothing would read them.
    if (!a || a.closed || status === "checking") return false;
    if (replyTo) a.replyTo = replyTo;
    changedAssignment(this.s.egg.db, id);
    if (voiceTurn || a.voiceTurn) {
      a.voiceTurn = voiceTurn;
      a.conversational = false;
      this.s.egg.db.setMeta(`voice:run:${id}`, voiceTurn ?? "");
    }
    // A correction or answer is part of the assignment if this stretch is interrupted later.
    this.s.egg.db.run(`UPDATE runs SET restart_context = json_set(restart_context, '$.extra',
      COALESCE(json_extract(restart_context, '$.extra'), '') || ?) WHERE id = ? AND restart_context IS NOT NULL`,
      `\nThe user added: ${words.trim()}`, id);
    if (status === "waiting" && this.s.stage.answerRun(id, words)) return true;
    a.steer.push([a.memory ? this.meanwhile(a.memory) : "", note, `The user: "${words.trim()}"`].filter(Boolean).join("\n\n"));
    a.leg?.abort();
    return true;
  }

  /** The owner changed a hatchling's model: its work in flight moves there at once, and goes on. */
  retarget(hatchling: string): void {
    for (const a of this.of(hatchling)) { if (a.closed || a.make) continue; a.retarget = true; a.leg?.abort(); }
  }

  /** Every piece of work a hatchling has in flight, told to the page whole: its own first. */
  protected work(hatchling: string): void { this.s.egg.stream.emit({ type: "work", hatchling, work: this.workOf(hatchling) }); }
  private workOf(hatchling: string): WorkItem[] {
    const list = this.of(hatchling).sort((x, y) => Number(x.slot !== hatchling) - Number(y.slot !== hatchling));
    return list.map((a) => {
      const status = this.get(a.run)?.status ?? "queued";
      const verifying = status === "done" && !!this.s.egg.db.meta(`checking:${a.run}`);
      const asking = status === "waiting" ? this.s.stage.askOf(a.run) : undefined;
      return { source: this.delivery(a.run), run: a.run, title: a.title, queue: this.s.egg.db.meta(`run:queue:${a.run}`), status: verifying ? "checking" : status, line: verifying ? "Verifying the result" : a.line, beside: a.slot !== hatchling || !!a.topic, ...(a.make ? { talk: a.thread } : {}), ...(this.requests.goalOf(a.run) ? { goal: true } : {}), ...(asking ? { asking } : {}) };
    });
  }
  /** What every hatchling has in flight now, for a page that has just opened. */
  workNow(): Record<string, WorkItem[]> { return Object.fromEntries([...new Set([...this.active.values()].map((a) => a.hatchling))].map((h) => [h, this.workOf(h)])); }

  /** The lasting work a hatchling has in flight now. */
  busyTopics(hatchling: string): Set<string> { return new Set(this.of(hatchling).flatMap((a) => (a.topic ? [a.topic] : []))); }

  /** A run's work is named by the first section it puts a card in, once. */
  named(id: string, title: string): void {
    const a = this.active.get(id);
    const t = title.trim().slice(0, 28);
    if (!a || a.named || !t) return;
    a.title = t;
    a.named = true;
    if (a.topic) this.topics.update(a.thread, a.topic, { title: t, named: true });
    this.work(a.hatchling);
  }

  /** What runs beside a memory's own did since it last heard, taken once. Its runs beside keep no memory, so this is how it knows. */
  protected meanwhile(key: string): string {
    const raw = this.s.egg.db.meta(`meanwhile:${key}`);
    if (!raw) return "";
    this.s.egg.db.run("DELETE FROM meta WHERE key = ?", `meanwhile:${key}`);
    const done = JSON.parse(raw) as { title?: string; request: string; said: string; status: string }[];
    return `Meanwhile, runs beside you did this for the user. Each keeps its own memory and can be picked up again. Use a result only when the current human turn refers to it:\n${done.map((d) => `- ${d.title ? `${d.title}. ` : ""}Asked: "${d.request}". ${d.status === "done" ? "Ended" : `Ended ${d.status}`}${d.said ? `, saying: "${d.said}"` : ""}.`).join("\n")}`;
  }

  /**
   * Data a run wrote for collections it is still building waits in meta (`landdata:<run>`) until its change is in:
   * when the run lands it, or when the owner accepts it later, held or clashed. Nothing the user said is dropped.
   */
  afterLanding(id: string, batch: { reason: string; ops: Op[] }): void {
    const key = `landdata:${id}`;
    this.s.egg.db.setMeta(key, JSON.stringify([...(JSON.parse(this.s.egg.db.meta(key) ?? "[]") as unknown[]), batch]));
  }
  /** Applies what waited for a run's change, now that it is in. What fails is said, never dropped silently. */
  landData(id: string, h: Hatchling, say: (t: string) => void = (t) => this.s.egg.stream.emit({ type: "notice", text: t })): void {
    const key = `landdata:${id}`;
    const batches = JSON.parse(this.s.egg.db.meta(key) ?? "[]") as { reason: string; ops: Op[] }[];
    this.s.egg.db.run("DELETE FROM meta WHERE key = ?", key);
    for (const b of batches) {
      try { applyOps(this.s.egg.data, { actor: h.id, run: id, reason: b.reason, ops: b.ops }, { scope: h.scope }); }
      catch (e) { say(`I could not save ${b.reason.toLowerCase().replace(/[.]$/, "")}: ${e instanceof OpsError ? e.errors[0]?.message ?? "invalid" : (e as Error).message}`.slice(0, 200)); }
    }
  }

  /** Stops one run, whatever else its hatchling has in flight. Resolves once it has really stopped. */
  async stopRun(id: string): Promise<boolean> {
    const a = this.active.get(id);
    if (!a) return false;
    this.abort(a, true);
    await a.done.catch(() => undefined);
    return true;
  }

  /** What a run has done so far, from its own log: the steps it took and the words it wrote, the last of each. */
  log(id: string): RunLog { return runLog(join(this.s.egg.dir, "runs", id, "events.jsonl")); }
}
