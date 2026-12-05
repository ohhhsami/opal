// The growth review: a checklist scored from evidence, a stage computed from the scores by fixed thresholds,
// and growth paths the user steers. The reviewer suggests. It never builds.
import { DIMENSIONS, type GrowthPath, GrowthRecord, growthWork, type Scores, STAGE_NAMES, stageFor } from "@egg/schema";
import { SCORE_LEVELS } from "../judges/index.ts";
import type { Services } from "../services.ts";
import { pathsFrom } from "./ideas.ts";
import { look, type Reviewed, withWritten } from "./look.ts";
import { type Evidence, hatchlingEvidence, moduleEvidence, subjectsOf } from "./signals.ts";

const clamp = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));

/** The checklist in code. Counting, arithmetic and dates are never left to a judge. */
export function scoreFrom(e: Evidence): Scores {
  const n = e.numbers;
  const fresh = n.days! <= 7 ? 1 : n.days! <= 30 ? 0.6 : Number.isFinite(n.days!) ? 0.3 : 0.2;
  if (e.kind === "hatchling") {
    // Only runs that ended count: one stopped by a restart or still going says nothing about the hatchling.
    const ended = n.done! + n.failed!;
    const used = n.accepted! + n.declined! ? n.accepted! / (n.accepted! + n.declined!) : n.done! ? 0.6 : 0.3;
    // Opal works on its own through the helpers it brought in.
    const own = Math.max(n.scheduled ? 0.85 : 0.3, e.first ? (n.helpersOnTheirOwn! >= 2 ? 0.9 : n.helpersOnTheirOwn! === 1 ? 0.6 : 0) : 0);
    return {
      // One finished run proves little: the share that finished counts in full only after six of them.
      purposeFit: clamp(ended ? (n.done! / ended) * (0.4 + 0.6 * Math.min(1, n.done! / 6)) : 0.3), dataCompleteness: clamp(used), views: clamp(n.reach ?? 0.5), inputEase: clamp(n.taught ?? 0.5),
      automation: own, freshness: n.runs! || n.talks ? fresh : 0.2, reliability: clamp(ended ? 1 - n.failed! / ended : 0.5),
    };
  }
  const gaps = e.deferred.length + e.missingBlocks.length;
  return {
    purposeFit: clamp((e.built ? 0.75 : 0) - 0.08 * gaps - (e.comments.length ? 0.15 : 0) + (n.records! > 0 ? 0.15 : 0)),
    dataCompleteness: clamp(n.records! ? 0.2 + 0.8 * n.fill! : 0.1),
    views: clamp(0.3 * (n.pages! > 0 ? 1 : 0) + 0.4 * n.layouts! + 0.3 * n.viewsOpened!),
    inputEase: clamp(n.inputCover!),
    automation: n.helpers! >= 2 ? 0.9 : n.helpers! === 1 ? (n.scheduled ? 0.7 : 0.5) : 0.1,
    freshness: n.records! ? fresh : 0.2,
    reliability: clamp(1 - 0.25 * n.fallbacks!),
  };
}

export class Growth {
  private s: Services;
  constructor(services: Services) { this.s = services; }

  get(subject: string): GrowthRecord | undefined {
    const row = this.s.egg.db.get<{ record: string }>("SELECT record FROM growth WHERE subject = ?", subject);
    return row && JSON.parse(row.record);
  }

  all(): GrowthRecord[] { return this.s.egg.db.all<{ record: string }>("SELECT record FROM growth").map((r) => JSON.parse(r.record)); }

  private save(record: GrowthRecord): void {
    this.s.egg.db.run("INSERT INTO growth (subject, record) VALUES (?, ?) ON CONFLICT(subject) DO UPDATE SET record = excluded.record", record.subject, JSON.stringify(record));
    this.s.egg.stream.emit({ type: "growth", subject: record.subject });
  }

  /** Step one: the checklist. A judge refines purpose fit where one is configured; the rest is computed. */
  private async checklist(e: Evidence, name: string): Promise<Scores> {
    const scores = scoreFrom(e);
    if (e.kind !== "module" || !e.built) return scores;
    const state = `Module "${name}". Facts: ${e.facts.join(". ") || "none"}. Left for later: ${e.deferred.map((d) => d.what).join("; ") || "nothing"}. The user said: ${e.comments.join(" / ") || "nothing"}.`;
    const answers = await this.s.judge(state, [{ type: "score", name: "purposeFit", instructions: "How fully does this module already cover what the user asked for?", levels: SCORE_LEVELS }]);
    const fit = answers?.find((a) => a.name === "purposeFit");
    return fit && fit.type === "score" && fit.confidence >= 0.55 ? { ...scores, purposeFit: clamp((scores.purposeFit + fit.score) / 2) } : scores;
  }

  async review(subject: { id: string; name: string; kind: "module" | "hatchling" }, basedOn: string): Promise<GrowthRecord> {
    return (await this.reviewOne(subject, basedOn)).record;
  }

  private async reviewOne(subject: { id: string; name: string; kind: "module" | "hatchling" }, basedOn: string): Promise<Reviewed> {
    const comments = (this.get(subject.id)?.comments ?? []).map((c) => c.text);
    const e = subject.kind === "module" ? moduleEvidence(this.s.egg, subject.id, comments) : hatchlingEvidence(this.s.egg, subject.id, comments);
    const scores = await this.checklist(e, subject.name);
    const previous = this.get(subject.id);
    const changed = !previous || DIMENSIONS.some((d) => Math.abs(previous.scores[d] - scores[d]) > 0.05) || previous.missing.length !== e.facts.length;
    // The rules cost nothing, so they are read every time. Only the model's look waits for a change (look.ts).
    const paths = pathsFrom(e, previous?.paths ?? [], scores);
    const fresh = paths.some((p) => p.status === "suggested" && !previous?.paths.some((x) => x.id === p.id));
    const record = GrowthRecord.parse({
      subject: subject.id, subjectKind: subject.kind, stage: stageFor(scores, e.built), scores,
      // Every missing item cites evidence. No evidence, no item.
      missing: e.facts.slice(0, 8).map((f) => ({ what: f.split(" › ").pop()!.slice(0, 160), evidence: f.slice(0, 240) })),
      paths, comments: previous?.comments ?? [], reviewedAt: new Date().toISOString(), basedOn, fresh: fresh || (previous?.fresh ?? false),
    });
    const stageChanged = previous && previous.stage !== record.stage;
    this.save(record);
    if (stageChanged) this.s.egg.stream.emit({ type: "notice", text: `${subject.name} is now ${STAGE_NAMES[record.stage]}` });
    return { record, evidence: e, name: subject.name, changed };
  }

  async reviewAll(basedOn: string): Promise<GrowthRecord[]> {
    this.s.egg.db.setMeta("growth:reviewed", String(Date.now()));
    const out: Reviewed[] = [];
    for (const subject of subjectsOf(this.s.egg.definition)) out.push(await this.reviewOne(subject, basedOn));
    const known = new Set(out.map((r) => r.record.subject));
    for (const r of this.all()) if (!known.has(r.subject)) { this.s.egg.db.run("DELETE FROM growth WHERE subject = ?", r.subject); this.s.egg.stream.emit({ type: "growth", subject: r.subject }); }
    // Step two: ideas that fit each job, written in one look.
    const written = await look(this.s, out);
    return out.map(({ record }) => {
      const now = this.get(record.subject) ?? record;
      const next = written.has(record.subject) ? withWritten(now, written.get(record.subject)!) : now;
      if (next !== now) this.save(next);
      return next;
    });
  }

  seen(subject: string): void { const r = this.get(subject); if (r?.fresh) this.save({ ...r, fresh: false }); }

  /** Comments outrank every other signal in the next review and the next build. */
  comment(subject: string, text: string, path: string | null = null): GrowthRecord | undefined {
    const r = this.get(subject);
    if (!r) return undefined;
    const next = { ...r, comments: [...r.comments, { at: new Date().toISOString(), path, text: text.slice(0, 1000) }] };
    this.save(next);
    return next;
  }

  private setPath(subject: string, path: string, status: GrowthPath["status"], issue?: string): { record: GrowthRecord; path: GrowthPath } | undefined {
    const r = this.get(subject);
    const p = r?.paths.find((x) => x.id === path);
    if (!r || !p) return undefined;
    const record = { ...r, paths: r.paths.map((x) => (x.id === path ? { ...x, status, issue } : x)) };
    this.save(record);
    return { record, path: { ...p, status, issue } };
  }

  decline(subject: string, path: string, comment?: string): void {
    this.setPath(subject, path, "declined");
    if (comment) this.comment(subject, comment, path);
  }

  /** Build approves the idea. Opal builds it, or the hatchling it is about does it as a task of its own. */
  grow(subject: string, path: string): boolean {
    if (!this.get(subject)?.paths.some((p) => p.id === path && p.status === "suggested")) return false;
    const set = this.setPath(subject, path, "approved");
    if (!set) return false;
    const p = set.path;
    const work = growthWork(p, set.record.subjectKind);
    const h = this.s.egg.definition.hatchlings[subject];
    const comments = set.record.comments.map((c) => c.text).join(" / ");
    const said = comments ? `\nThe user's comments on this part of the workspace, which outrank everything else: ${comments}` : "";
    const self = p.by === "self" && !!h;
    const request = self ? work.task : `Grow ${subject}: ${p.title}`;
    const extra = self ? `The owner asked for this from your growth view. Why: ${p.why}${said}`
      : `What to do: ${work.task}\nWhy: ${p.why}\nIt should unlock: ${work.benefit}${said}`;
    if (self && h.runs === "cloud+local" && h.kind !== "first") {
      this.s.errands.grow(h, path, `${request}\n${extra}`);
    } else {
      void this.s.runs.start({
        hatchling: self ? h.id : "h_first", origin: "growth", growthPath: path, request, extra,
        busy: "beside", memory: `growth:${subject}:${path}`,
      }).then((outcome) => {
        const done = outcome && (outcome.merged || self && outcome.run.status === "done");
        const issue = done ? undefined : outcome?.run.note ?? (outcome?.run.status === "done"
          ? "Opal finished without applying a build." : "The run stopped. Try again.");
        this.finished(subject, path, issue);
      }, () => this.finished(subject, path, "The run could not start. Try again."));
    }
    return true;
  }

  finished(subject: string, path: string, issue?: string): void {
    if (!this.get(subject)?.paths.some(p => p.id === path && p.status === "approved")) return;
    const set = this.setPath(subject, path, issue ? "suggested" : "built", issue?.slice(0, 240));
    if (!set) return;
    this.s.egg.stream.emit({ type: "notice", text: issue ? issue.slice(0, 240) : `Finished · ${set.path.title}` });
    const h = this.s.egg.definition.hatchlings[subject];
    if (!issue && h) void this.review({ id: h.id, name: h.name ?? (h.kind === "first" ? "Opal" : "Helper"), kind: "hatchling" }, "after-build").catch(() => undefined);
  }

  /** What the analyst is told about how the app is used. */
  usageNotes(): string {
    const rows = this.s.egg.db.all<{ key: string; count: number }>("SELECT key, count FROM usage WHERE count > 0 ORDER BY count DESC, key");
    const opened = new Set(rows.map((r) => r.key));
    const never = Object.keys(this.s.egg.definition.views).filter((v) => !opened.has(`view:${v}`));
    return `Usage so far:\n${rows.slice(0, 30).map((r) => `${r.key} opened ${r.count} times`).join("\n") || "none recorded"}\nNever opened: ${never.join(", ") || "none"}`;
  }

  /** Owner feedback available when a helper looks up other work. */
  commentsFor(): string {
    const lines = this.all().flatMap((r) => r.comments.slice(-3).map((c) => `${r.subject}: ${c.text}`));
    return lines.length ? `The user's growth comments, which outrank other signals:\n${lines.join("\n")}` : "";
  }
}
