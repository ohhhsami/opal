// A run: one hatchling doing one job. The daemon opens its worktree, drives the agent, reads its events,
// takes the result through the gate, and sends errors back at most three times.
import { formatErrors, tidyList } from "@egg/checker";
import type { Hatchling, Run, RunEvent, RunStatus, SpendKind } from "@egg/schema";
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { allowedDirs } from "../definition/classify.ts";
import { itemTitles } from "../definition/items.ts";
import { eggMap, mapChanges } from "../definition/map.ts";
import { applyPendingMigrations } from "../definition/structure.ts";
import type { Services } from "../services.ts";
import { moduleSigs, modulesTouched } from "../spend/modules.ts";
import { signal } from "../stage.ts";
import type { Chain } from "../talks.ts";
import { buildBrief } from "./brief.ts";
import type { DriveResult, DriveUsage } from "./driver.ts";
import { eggTools } from "./tools.ts";

/** `talk` is the conversation the turn belongs to, when it is not a thread. `chain` is set for a turn another hatchling's message started. `memory` names a session of its own, for work that is no part of any conversation. */
export type StartInput = { hatchling: string; request: string; origin: "chat" | "stork" | "schedule" | "growth" | "review" | "action" | "message"; extra?: string; growthPath?: string; silent?: boolean; talk?: string; chain?: Chain; memory?: string };
export type Outcome = { run: Run; text: string; merged: boolean };

const SKILLS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills");
const MAX_RETRIES = 3;

const stamp = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
const subjectOf = (request: string) => { const s = request.replace(/\s+/g, " ").trim().replace(/^(please|can you|could you|help me|i want to|i need to)\s+/i, ""); return (s.charAt(0).toUpperCase() + s.slice(1)).slice(0, 68).replace(/[.?!]+$/, ""); };

export class Runs {
  private active = new Map<string, { run: string; abort: AbortController; done: Promise<Outcome> }>();
  private counter = 0;
  private s: Services;
  constructor(services: Services) {
    this.s = services;
    // A daemon restart loses nothing but must not leave runs looking alive.
    services.egg.db.run("UPDATE runs SET status = 'stopped', ended_at = ?, note = 'Interrupted by a restart' WHERE status IN ('queued', 'running', 'checking', 'waiting')", new Date().toISOString());
  }

  get(id: string): Run | undefined {
    const r = this.s.egg.db.get<Record<string, string | number | null>>("SELECT * FROM runs WHERE id = ?", id);
    return r && { id: String(r.id), hatchling: String(r.hatchling), request: String(r.request), status: r.status as RunStatus, startedAt: String(r.started_at), endedAt: r.ended_at as string | null, commit: r.commit_id as string | null, tokens: Number(r.tokens), note: r.note as string | null, session: r.session as string | null };
  }

  list(limit = 50): Run[] {
    return this.s.egg.db.all<{ id: string }>("SELECT id FROM runs ORDER BY started_at DESC LIMIT ?", limit).map((r) => this.get(r.id)!);
  }

  running(hatchling?: string): Run[] { return [...this.active.entries()].filter(([h]) => !hatchling || h === hatchling).map(([, a]) => this.get(a.run)!).filter(Boolean); }

  setStatus(id: string, status: RunStatus, note?: string): void {
    const run = this.get(id);
    if (!run) return;
    const ended = ["done", "failed", "stopped", "over-budget"].includes(status) ? new Date().toISOString() : null;
    this.s.egg.db.run("UPDATE runs SET status = ?, note = COALESCE(?, note), ended_at = COALESCE(?, ended_at) WHERE id = ?", status, note ?? null, ended, id);
    this.event(run, { type: "status", status, note });
  }

  private seq = new Map<string, number>();
  /** The talk each run in flight belongs to, so a summary mark lands in it. */
  private talkOf = new Map<string, string>();
  private event(run: Run, event: RunEvent): void {
    const n = (this.seq.get(run.id) ?? 0) + 1;
    this.seq.set(run.id, n);
    const file = join(this.s.egg.dir, "runs", run.id, "events.jsonl");
    try { mkdirSync(dirname(file), { recursive: true }); appendFileSync(file, JSON.stringify({ seq: n, at: new Date().toISOString(), ...event }) + "\n"); } catch { /* the log is best effort */ }
    this.s.egg.stream.emit({ type: "run", run: run.id, hatchling: run.hatchling, event });
    if (event.type === "tool_use") this.s.egg.stream.emit({ type: "activity", run: run.id, hatchling: run.hatchling, line: event.label });
    if (event.type === "compacted") this.s.stage.compacted(run.hatchling, this.talkOf.get(run.id));
  }

  /** Stops a run and everything it started, and resolves once it has really stopped. */
  async stop(hatchling: string): Promise<boolean> {
    const a = this.active.get(hatchling);
    if (!a) return false;
    a.abort.abort();
    this.s.stage.dropAsks();
    await a.done.catch(() => undefined);
    return true;
  }

  /** Starts a run once the hatchling is free, waiting at most `waitMs`. Null if it stayed busy. */
  async startWhenFree(input: StartInput, waitMs: number): Promise<Outcome | null> {
    const until = Date.now() + waitMs;
    for (let a = this.active.get(input.hatchling); a; a = this.active.get(input.hatchling)) {
      const left = until - Date.now();
      if (left <= 0) return null;
      await Promise.race([a.done.catch(() => undefined), new Promise((r) => setTimeout(r, left))]);
    }
    return this.start(input);
  }

  /** Starts a run. Only one run per hatchling at a time: a new chat turn replaces the one in flight. */
  async start(input: StartInput): Promise<Outcome | null> {
    const h = this.s.egg.definition.hatchlings[input.hatchling];
    if (!h) throw new Error(`No hatchling ${input.hatchling}`);
    if (this.active.has(h.id)) {
      if (input.origin !== "chat") return null;
      await this.stop(h.id);
    }
    const id = `run_${stamp()}_${++this.counter}`;
    const now = new Date().toISOString();
    this.s.egg.db.run("INSERT INTO runs (id, hatchling, request, status, started_at) VALUES (?, ?, ?, 'queued', ?)", id, h.id, input.request, now);
    const run = this.get(id)!;
    const abort = new AbortController();
    if (input.talk) this.talkOf.set(id, input.talk);
    const done = this.execute(run, h, input, abort).finally(() => { this.talkOf.delete(id); if (this.active.get(h.id)?.run === id) this.active.delete(h.id); });
    this.active.set(h.id, { run: id, abort, done });
    return done;
  }

  private recordCounts(): Record<string, number> {
    const rows = this.s.egg.db.all<{ collection: string; n: number }>("SELECT collection, COUNT(*) AS n FROM records WHERE deleted_at IS NULL GROUP BY collection");
    return Object.fromEntries(rows.map((r) => [r.collection, r.n]));
  }

  private runsToday(hatchling: string): number {
    const day = new Date().toISOString().slice(0, 10);
    return this.s.egg.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM runs WHERE hatchling = ? AND substr(started_at, 1, 10) = ? AND status != 'over-budget'", hatchling, day)?.n ?? 0;
  }

  private async execute(run: Run, h: Hatchling, input: StartInput, abort: AbortController): Promise<Outcome> {
    const { egg, stage } = this.s;
    const say = (text: string) => { if (!input.silent && text.trim()) this.s.speak(text, h.id, run.id, input.talk); };
    const finish = (status: RunStatus, text: string, merged = false, note?: string): Outcome => {
      this.setStatus(run.id, status, note);
      egg.stream.emit({ type: "activity", run: run.id, hatchling: h.id, line: null });
      return { run: this.get(run.id)!, text, merged };
    };

    // A run that would exceed its budget stops and says so.
    if (this.runsToday(h.id) > h.budget.runsPerDay) {
      say("I have used today's budget.");
      return finish("over-budget", "", false, "Daily run budget reached");
    }
    const writes = allowedDirs(h).length > 0;
    let tree: string | null = null;
    let cwd = join(egg.dir, "runs", "scratch", h.id);
    mkdirSync(cwd, { recursive: true });
    if (writes) cwd = tree = await egg.gate.open(run.id, h.id);
    this.setStatus(run.id, "running");

    const tools = eggTools(this.s, { id: run.id, hatchling: h, tree, origin: input.origin, talk: input.talk, chain: input.chain ?? { depth: 0, waiting: [] } });
    const brief = buildBrief(h, egg.definition, egg.definition.notes[h.id] ?? "", !!(this.s.keys.cloudUrl && this.s.keys.cloudToken));
    const network = Array.isArray(h.scope.internet) ? h.scope.internet : [];
    let prompt = [input.request, input.extra].filter(Boolean).join("\n\n");
    // The first hatchling's memory goes with the conversation: a new thread or talk starts with a clear head.
    // Every other hatchling keeps one memory, whichever conversation it is in.
    const sessionKey = input.memory ? `session:${h.id}:${input.memory}` : h.kind === "first" ? `session:${h.id}:${input.talk ?? this.s.stage.thread}` : `session:${h.id}`;
    let session = egg.db.meta(sessionKey) ?? null;
    // The map travels with the turn: whole when the session is new, only what changed when it resumes.
    const mapKey = `map:${sessionKey}`;
    // What an egg built before the way-around rules still breaks travels with the map, so the hatchling tidies it.
    const tidy = tidyList(egg.definition, itemTitles(egg.db, egg.definition)).filter((t) => !h.module || t.module === h.module);
    const map = eggMap(egg.definition, this.recordCounts(), { module: h.module }) + (writes && tidy.length ? `\n\nto tidy:\n${tidy.map((t) => `- ${t.line}`).join("\n")}` : "");
    const before = session ? egg.db.meta(mapKey) : undefined;
    const whole = `## The map\n\n${map}`;
    const changes = before === undefined ? null : mapChanges(before, map);
    const fresh = (p: string) => [whole, p].join("\n\n");
    prompt = changes === null ? fresh(prompt) : changes ? `## The map, changed since your last turn\n\n${changes}\n\n${prompt}` : prompt;
    const opening = prompt;
    egg.db.setMeta(mapKey, map);
    let tokens = 0;
    // Everything the run used goes in the ledger when it ends, however it ends, against what it turned out to be.
    const used: DriveUsage[] = [];
    const modulesBefore = moduleSigs(egg.definition);
    let result: DriveResult = { ok: false, text: "", tokens: 0 };
    let merged = false;
    let keepBranch = false;
    try {
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        const drive = (resume: string | null) => this.s.driver.drive({
          run: run.id, cwd, brief, prompt, tools, model: h.model ?? this.s.settings.models.thinker, resume, signal: abort.signal, writes, network,
          skills: SKILLS, sandbox: this.s.settings.sandbox, maxTokens: h.budget.tokensPerRun - tokens, onEvent: (e) => this.event(run, e),
        });
        result = await drive(session);
        // A session that can no longer be resumed must not stop the conversation. A new session needs the whole map.
        if (!result.ok && session && !abort.signal.aborted && !result.overBudget && result.tokens === 0) {
          if (prompt === opening && changes !== null) prompt = fresh([input.request, input.extra].filter(Boolean).join("\n\n"));
          used.push(...(result.usage ?? []));
          result = await drive(null);
        }
        used.push(...(result.usage ?? []));
        tokens += result.tokens;
        egg.db.run("UPDATE runs SET tokens = ?, session = ? WHERE id = ?", tokens, result.session ?? null, run.id);
        if (result.session) { session = result.session; egg.db.setMeta(sessionKey, result.session); }

        if (abort.signal.aborted) return finish("stopped", "", false, "Stopped");
        if (result.overBudget) { say("I ran out of budget and stopped."); return finish("over-budget", result.text, false, "Token budget reached"); }
        if (!result.ok) {
          signal(egg, "run-failed", h.id, { run: run.id, error: result.error });
          say("Something went wrong on my side.");
          return finish("failed", "", false, result.error?.slice(0, 300));
        }
        if (!tree) break;

        this.setStatus(run.id, "checking");
        const landed = await egg.gate.land(run.id, { hatchling: h, request: input.request, subject: subjectOf(input.request), growthPath: input.growthPath });
        if (landed.status === "merged") { merged = true; egg.db.run("UPDATE runs SET commit_id = ? WHERE id = ?", landed.commit, run.id); await applyPendingMigrations(egg); break; }
        if (landed.status === "nothing") break;
        if (landed.status === "held" || landed.status === "conflict") { keepBranch = true; break; }
        if (attempt === MAX_RETRIES) {
          // Still failing after three tries: nothing merges, the failure is reported and the branch is kept.
          keepBranch = true;
          signal(egg, "checker-fallback", h.module ?? null, { run: run.id, errors: landed.errors.slice(0, 10) });
          say("That did not pass my own checks, so nothing changed.");
          return finish("failed", result.text, false, formatErrors(landed.errors, 5));
        }
        this.setStatus(run.id, "running", "fixing");
        prompt = `The gate rejected your change, so nothing was applied. Fix every error below in your working folder, call check until it returns OK, then finish with one short sentence.\n\n${formatErrors(landed.errors)}`;
      }
      say(result.text);
      const outcome = finish("done", result.text, merged);
      if (merged) this.s.afterBuild(h, run.id, input);
      return outcome;
    } catch (e) {
      signal(egg, "run-failed", h.id, { run: run.id, error: (e as Error).message });
      say("Something went wrong on my side.");
      return finish("failed", "", false, (e as Error).message.slice(0, 300));
    } finally {
      stage.dropAsks();
      if (tree) await egg.gate.close(run.id, keepBranch).catch(() => undefined);
      // A keeper's work is its module's. Anyone else's is put against the modules the change touched, or none.
      const kind: SpendKind = input.origin === "schedule" || input.origin === "action" ? "routine" : input.origin === "review" || input.origin === "stork" ? "review" : merged ? "build" : "think";
      const modules = h.module ? [h.module] : merged ? modulesTouched(modulesBefore, egg.definition) : [];
      try { for (const u of used) this.s.spend.share({ ...u, kind, hatchling: h.id, run: run.id }, modules); } catch { /* the ledger never fails a run */ }
    }
  }
}
