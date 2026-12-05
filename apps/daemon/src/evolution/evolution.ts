// Idle, evidence-driven evolution. The daemon grades the work and owns the active parent.
import { randomUUID } from "node:crypto";
import type { EvolutionArm, EvolutionHistory, EvolutionTrial, EvolutionUse } from "@egg/schema";
import type { Services } from "../services.ts";
import type { EggTool } from "../runs/driver.ts";
import { evaluate, propose } from "./trial.ts";
import { planningCase } from "./planning-case.ts";
import { fixture } from "./cases.ts";
import { applyMethod } from "./method.ts";
import { budgetOn } from "../config.ts";

type Trial = EvolutionTrial & { seenThrough?: number };
type Row = Pick<Trial, "id" | "helper" | "agent" | "model" | "at" | "revision" | "status"> & { detail: string };
const unpack = ({ detail, ...row }: Row): Trial => ({ ...row, ...JSON.parse(detail) });
const DAY = 86_400_000;
const normal = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

function verdict(parent: EvolutionArm, candidate: EvolutionArm) {
  if (!candidate.passed) {
    const failed = Object.entries(candidate.checks ?? {}).filter(([, ok]) => !ok).map(([name]) => name);
    return { keep: false, reason: "Candidate failed: " + failed.join(", ") + "." };
  }
  if (parent.usd === null || candidate.usd === null || !Number.isFinite(parent.usd) || !Number.isFinite(candidate.usd) || parent.usd < 0 || candidate.usd < 0) {
    return { keep: false, reason: "Missing comparable model costs." };
  }
  if (candidate.usd > parent.usd) return { keep: false, reason: "Candidate cost more than its parent." };
  if (!parent.passed) return { keep: true, reason: "Corrected a parent failure at equal or lower cost." };
  if (parent.tokens != null && parent.tokens > 0 && candidate.tokens != null && candidate.tokens > 0 && candidate.tokens <= parent.tokens * 0.9) {
    return { keep: true, reason: "Used at least 10% fewer tokens at equal or lower cost." };
  }
  if (parent.usd > 0 && candidate.usd <= parent.usd * 0.9) return { keep: true, reason: "Reduced API cost by at least 10%." };
  return { keep: false, reason: "Neither tokens nor API cost fell by 10%." };
}

export class Evolution {
  private active?: AbortController;
  private task?: Promise<void>;
  private stopped = false;
  private s: Services;
  constructor(s: Services) {
    this.s = s;
    for (const row of this.db.all<Row>("SELECT * FROM evolution_trials WHERE status='testing'")) {
      this.save(unpack(row), "interrupted", "Daemon restarted during the trial.");
    }
  }
  private get db() { return this.s.egg.db; }
  history(helper: string): EvolutionHistory {
    return { trials: this.db.all<Row>("SELECT * FROM evolution_trials WHERE helper=? ORDER BY id DESC", helper).map(unpack) };
  }
  uses(helper: string, id: number, offset: number): EvolutionUse[] {
    return this.db.all<EvolutionUse>(`SELECT r.id, r.started_at AS at, r.request, r.status, r.tokens FROM evolution_lookups l JOIN runs r ON r.id=l.run
      WHERE l.helper=? AND l.trial=? ORDER BY r.started_at DESC,r.id DESC LIMIT 21 OFFSET ?`, helper, id, offset);
  }
  private current(helper: string, agent: string, model: string) {
    const row = this.db.get<Row>("SELECT * FROM evolution_trials WHERE helper=? AND agent=? AND model=? AND status='active' ORDER BY id DESC LIMIT 1", helper, agent, model);
    return row ? unpack(row) : undefined;
  }
  private save(t: Trial, status: Trial["status"], reason: string) {
    const { id, helper, agent, model, at, revision, status: prior, ...detail } = t;
    this.db.run("UPDATE evolution_trials SET status=?,detail=? WHERE id=?", status, JSON.stringify({ ...detail, reason }), id);
  }
  revert(helper: string, id: number) {
    return this.db.transaction(() => {
      const row = this.db.get<Row>("SELECT * FROM evolution_trials WHERE helper=? AND id=? AND status='active'", helper, id);
      if (!row) return false;
      const t = unpack(row);
      this.save({ ...t, revertedAt: new Date().toISOString() }, "reverted", t.reason);
      if (t.parent) this.db.run("UPDATE evolution_trials SET status='active' WHERE id=? AND helper=? AND agent=? AND model=? AND status='superseded'", t.parent, helper, t.agent, t.model);
      if (this.db.get("SELECT 1 FROM evolution_trials WHERE helper=? AND agent=? AND model=? AND status='testing'", helper, t.agent, t.model)) this.active?.abort("Parent restored during the trial.");
      return true;
    });
  }

  dispatch(helper: string, agent: string, model: string | null, run: string, prompt: string, tools: EggTool[]) {
    if (!model || (agent !== "claude" && agent !== "codex")) return { prompt, tools, observe: undefined };
    let active: Trial | undefined;
    try {
      active = this.current(helper, agent, model);
      this.db.run("INSERT OR IGNORE INTO evolution_lookups(run,helper,agent,model,trial,full) VALUES (?,?,?,?,?,0)", run, helper, agent, model, active?.id ?? 0);
    } catch { return { prompt, tools, observe: undefined }; } // Keep the normal method if a dispatch cannot be traced.
    const trial = active?.id ?? 0;
    return { ...applyMethod(active, prompt, tools), observe: (name: string) => {
      const tool = name.replace(/^mcp__egg__/, "").toLowerCase();
      const activity = ["query","other_work","read_result","ops","delegate","check","ask_user","bus","read","edit","write","bash","apply_patch"].includes(tool) ? tool : "other";
      try { this.db.run(`INSERT INTO evolution_actions(run,agent,model,trial,activity,calls) VALUES(?,?,?,?,?,1)
        ON CONFLICT(run,agent,model,trial,activity) DO UPDATE SET calls=calls+1`, run, agent, model, trial, activity); } catch { /* Optional counts must not interrupt the real tool. */ }
    } };
  }

  tick(now: Date): Promise<void> | undefined {
    if (this.stopped || this.task || this.s.runs.running().length) return;
    if (now.getTime() - Number(this.db.meta("evolution:last") ?? 0) < DAY) return;
    // A row is inserted once per distinct run and active revision. Only new work on the current parent qualifies.
    const groups = this.db.all<{ helper: string; agent: string; model: string; trial: number; seenThrough: number }>(`WITH subjects AS (
      SELECT helper,agent,model,max(id) AS lastId,max(CASE WHEN status='active' THEN id ELSE 0 END) AS activeId,
        max(coalesce(json_extract(detail,'$.seenThrough'),0)) AS cursor FROM evolution_trials GROUP BY helper,agent,model)
      SELECT l.helper,l.agent,l.model,l.trial,max(l.rowid) AS seenThrough FROM evolution_lookups l JOIN runs r ON r.id=l.run
      LEFT JOIN subjects s USING(helper,agent,model) WHERE r.status IN ('done','failed','over-budget') AND l.trial=coalesce(s.activeId,0)
      AND l.rowid>coalesce(s.cursor,0) GROUP BY l.helper,l.agent,l.model,l.trial HAVING count(*)>=2 ORDER BY coalesce(s.lastId,0),max(l.rowid) DESC`);
    const target = groups.find(g => {
      const h = this.s.egg.definition.hatchlings[g.helper];
      return h && !this.s.limits.until(g.model) && (!budgetOn(this.s.settings) || this.s.runs.runsToday(h.id) < h.budget.runsPerDay);
    });
    if (!target) return;
    const since = new Date(now.getTime() - 180_000).toISOString();
    if (this.db.get("SELECT 1 FROM stage WHERE at>=? AND kind='bubble' AND json_extract(json,'$.who')='user' LIMIT 1", since)) return;
    const { helper, agent, model, seenThrough } = target;
    const parent = this.current(helper, agent, model);
    const evidence = this.db.all<EvolutionUse>(`SELECT r.id,r.started_at AS at,r.request,r.status,r.tokens FROM evolution_lookups l JOIN runs r ON r.id=l.run
      WHERE l.helper=? AND l.agent=? AND l.model=? AND l.trial=? AND l.rowid<=? AND r.status IN ('done','failed','over-budget') ORDER BY l.rowid DESC LIMIT 2`,
      helper, agent, model, target.trial, seenThrough);
    for (const e of evidence) {
      const observed = this.db.all<{ activity: string; calls: number }>("SELECT activity,calls FROM evolution_actions WHERE run=? AND agent=? AND model=? AND trial=?", e.id, agent, model, target.trial);
      e.actions = Object.fromEntries(observed.map(row => [row.activity, row.calls]));
    }
    const detail = { evidence, seenThrough, parent: parent?.id ?? null, generation: parent ? (parent.generation ?? 1) + 1 : 1,
      arms: [] as EvolutionArm[], instruction: "", title: "Working method trial", reason: "Drafting a variation after new helper runs." };
    const at = now.toISOString();
    const revision = randomUUID();
    const id = this.db.transaction(() => {
      this.db.setMeta("evolution:last", String(now.getTime()));
      return this.db.run("INSERT INTO evolution_trials(helper,agent,model,revision,at,status,detail) VALUES(?,?,?,?,?,'testing',?)",
        helper, agent, model, revision, at, JSON.stringify(detail)).lastInsertRowid;
    });
    this.active = new AbortController();
    const signal = AbortSignal.any([this.active.signal, AbortSignal.timeout(300_000)]);
    this.task = this.trial({ ...detail, id, helper, agent, model, at, status: "testing", revision }, parent, signal)
      .finally(() => { this.active = undefined; this.task = undefined; });
    return this.task.catch(() => {});
  }
  private async trial(t: Trial, parent: Trial | undefined, signal: AbortSignal) {
    try {
      const prior = this.db.all<Row>("SELECT * FROM evolution_trials WHERE helper=? AND agent=? AND model=? AND id<? ORDER BY id DESC", t.helper, t.agent, t.model, t.id).map(unpack);
      const { proposal, usd } = await propose(this.s, t, parent, prior, signal);
      t.proposalUsd = usd;
      if (!proposal) { this.save(t, "rejected", "The proposed method was empty or invalid."); return; }
      Object.assign(t, proposal);
      if (prior.some(p => normal(p.instruction) === normal(t.instruction) && p.status !== "interrupted")) {
        this.save(t, "rejected", "This helper already tested the same method."); return;
      }
      this.save(t, "testing", "Comparing the parent and candidate.");
      const comparisons: string[] = [];
      for (const set of ["trial", "holdout"] as const) {
        const sample = set === "trial" ? fixture() : planningCase();
        const order = set === "trial" ? ["original", "candidate"] as const : ["candidate", "original"] as const;
        for (const policy of order) {
          const arm = await evaluate(this.s, t, policy === "original" ? parent : t, sample, set, policy, signal);
          t.arms.push(arm);
          this.save(t, "testing", "Comparing the parent and candidate.");
          signal.throwIfAborted();
        }
        const pair = t.arms.filter(a => a.set === set);
        const decision = verdict(pair.find(a => a.policy === "original")!, pair.find(a => a.policy === "candidate")!);
        const reason = (set === "trial" ? "Trial. " : "Fresh cases. ") + decision.reason;
        if (!decision.keep) { this.save(t, "rejected", reason); return; }
        comparisons.push(reason);
      }
      this.db.transaction(() => {
        if (this.current(t.helper, t.agent, t.model)?.id !== parent?.id) { this.save(t, "interrupted", "Parent changed during the trial."); return; }
        if (parent) this.save(parent, "superseded", parent.reason);
        this.save(t, "active", comparisons.join(" "));
      });
    } catch {
      const reason = typeof signal.reason === "string" ? signal.reason : signal.aborted ? "Trial reached its time limit." : "Trial execution failed.";
      this.save(t, "interrupted", reason);
    }
  }
  interrupt(): void { this.active?.abort("Trial stopped when foreground work arrived."); }
  async stop(): Promise<void> { this.stopped = true; this.active?.abort("Daemon stopped during the trial."); await this.task; }
}
