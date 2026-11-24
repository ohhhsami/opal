// The growth review: a checklist scored from evidence, a stage computed from the scores by fixed thresholds,
// and growth paths the user steers. The reviewer suggests. It never builds.
import { DIMENSIONS, type GrowthPath, GrowthRecord, type Scores, slug, stageFor } from "@egg/schema";
import { SCORE_LEVELS } from "../judges/index.ts";
import type { Services } from "../services.ts";
import { type Evidence, hatchlingEvidence, moduleEvidence, subjectsOf } from "./signals.ts";

const clamp = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
const COST = { small: 20_000, medium: 60_000, large: 150_000 } as const;

/** The checklist in code. Counting, arithmetic and dates are never left to a judge. */
export function scoreFrom(e: Evidence): Scores {
  const n = e.numbers;
  const fresh = n.days! <= 7 ? 1 : n.days! <= 30 ? 0.6 : Number.isFinite(n.days!) ? 0.3 : 0.2;
  if (e.kind === "hatchling") {
    const total = Math.max(1, n.runs!);
    const used = n.accepted! + n.declined! ? n.accepted! / (n.accepted! + n.declined!) : n.done! ? 0.6 : 0.3;
    return {
      purposeFit: clamp(n.runs! ? n.done! / total : 0.3), dataCompleteness: clamp(used), views: 0.5, inputEase: 0.5,
      automation: n.scheduled ? 0.85 : 0.3, freshness: n.runs! ? fresh : 0.2, reliability: clamp(n.runs! ? 1 - n.failed! / total : 0.5),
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

function pathsFrom(e: Evidence, previous: GrowthPath[]): GrowthPath[] {
  const drafts: GrowthPath[] = [];
  for (const d of e.deferred) drafts.push({ id: `gp_${slug(d.what)}`, title: d.what.slice(0, 60), why: d.why.slice(0, 240), unlocks: d.what.slice(0, 160), estTokens: COST[d.cost as keyof typeof COST] ?? COST.medium, needs: [], status: "suggested" });
  for (const b of e.missingBlocks) drafts.push({ id: `gp_block_${slug(b.wanted)}`, title: b.wanted.slice(0, 60), why: `Shown with ${b.used} for now`, unlocks: b.wanted.slice(0, 160), estTokens: 0, needs: ["new-block"], status: "suggested" });
  if (e.kind === "module" && e.numbers.helpers === 0 && e.numbers.records! >= 5) drafts.push({ id: "gp_tidier", title: "A hatchling that keeps this tidy", why: "No hatchling looks after this module", unlocks: "Duplicates and loose values get cleaned up", estTokens: 30_000, needs: ["new-hatchling"], status: "suggested" });
  if (e.kind === "module" && e.numbers.inputCover! < 1 && e.built) drafts.push({ id: "gp_input", title: "A quicker way to add", why: e.facts.find((f) => f.includes("no way to add")) ?? "Some collections have no input", unlocks: "One line adds a record", estTokens: 15_000, needs: [], status: "suggested" });
  if (e.kind === "hatchling" && e.numbers.scheduled === 0 && e.subject !== "h_first") drafts.push({ id: "gp_schedule", title: "Run on a schedule", why: "It only runs when asked", unlocks: "Works without being asked", estTokens: 0, needs: ["user-input"], status: "suggested" });
  // A declined path is not suggested again; an approved or built one keeps its status.
  const seen = new Map(previous.map((p) => [p.id, p]));
  const out = drafts.filter((d, i) => drafts.findIndex((x) => x.id === d.id) === i).map((d) => (seen.has(d.id) ? { ...d, status: seen.get(d.id)!.status } : d));
  for (const p of previous) if (!out.some((d) => d.id === p.id) && p.status !== "suggested") out.push(p);
  return out.filter((p) => p.status !== "declined" || previous.some((x) => x.id === p.id)).slice(0, 8);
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
    const previous = this.get(subject.id);
    const comments = (previous?.comments ?? []).map((c) => c.text);
    const e = subject.kind === "module" ? moduleEvidence(this.s.egg, subject.id, comments) : hatchlingEvidence(this.s.egg, subject.id, comments);
    const scores = await this.checklist(e, subject.name);
    const changed = !previous || DIMENSIONS.some((d) => Math.abs(previous.scores[d] - scores[d]) > 0.05) || previous.missing.length !== e.facts.length;
    // Step two only if the checklist answers changed since the last review.
    const paths = changed ? pathsFrom(e, previous?.paths ?? []) : previous!.paths;
    const fresh = paths.some((p) => p.status === "suggested" && !previous?.paths.some((x) => x.id === p.id));
    const record = GrowthRecord.parse({
      subject: subject.id, subjectKind: subject.kind, stage: stageFor(scores, e.built), scores,
      // Every missing item cites evidence. No evidence, no item.
      missing: e.facts.slice(0, 8).map((f) => ({ what: f.split(" › ").pop()!.slice(0, 160), evidence: f.slice(0, 240) })),
      paths, comments: previous?.comments ?? [], reviewedAt: new Date().toISOString(), basedOn, fresh: fresh || (previous?.fresh ?? false),
    });
    const stageChanged = previous && previous.stage !== record.stage;
    this.save(record);
    if (stageChanged) this.s.egg.stream.emit({ type: "notice", text: `${subject.name} is now ${record.stage}` });
    return record;
  }

  async reviewAll(basedOn: string): Promise<GrowthRecord[]> {
    this.s.egg.db.setMeta("growth:reviewed", String(Date.now()));
    const out: GrowthRecord[] = [];
    for (const subject of subjectsOf(this.s.egg.definition)) out.push(await this.review(subject, basedOn));
    const known = new Set(out.map((r) => r.subject));
    for (const r of this.all()) if (!known.has(r.subject)) this.s.egg.db.run("DELETE FROM growth WHERE subject = ?", r.subject);
    return out;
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

  private setPath(subject: string, path: string, status: GrowthPath["status"]): { record: GrowthRecord; path: GrowthPath } | undefined {
    const r = this.get(subject);
    const p = r?.paths.find((x) => x.id === path);
    if (!r || !p) return undefined;
    const record = { ...r, paths: r.paths.map((x) => (x.id === path ? { ...x, status } : x)) };
    this.save(record);
    return { record, path: { ...p, status } };
  }

  decline(subject: string, path: string, comment?: string): void {
    this.setPath(subject, path, "declined");
    if (comment) this.comment(subject, comment, path);
  }

  /** "Grow this" approves the path. It becomes a build task for the first hatchling. */
  grow(subject: string, path: string): void {
    const set = this.setPath(subject, path, "approved");
    if (!set) return;
    const comments = set.record.comments.map((c) => c.text).join(" / ");
    void this.s.runs.start({
      hatchling: "h_first", origin: "growth", growthPath: path,
      request: `Grow ${subject}: ${set.path.title}`,
      extra: `Why: ${set.path.why}\nIt should unlock: ${set.path.unlocks}${comments ? `\nThe user's comments on this part of the egg, which outrank everything else: ${comments}` : ""}`,
    }).then((o) => { if (o?.merged) this.setPath(subject, path, "built"); });
  }

  /** What the analyst is told about how the app is used. */
  usageNotes(): string {
    const rows = this.s.egg.db.all<{ key: string; count: number }>("SELECT key, count FROM usage ORDER BY count DESC LIMIT 30");
    const never = Object.keys(this.s.egg.definition.views).filter((v) => !rows.some((r) => r.key === `view:${v}`));
    return `Usage so far:\n${rows.map((r) => `${r.key} opened ${r.count} times`).join("\n") || "none recorded"}\nNever opened: ${never.join(", ") || "none"}`;
  }

  /** Comments the first hatchling should hear with its next build. */
  commentsFor(): string {
    const lines = this.all().flatMap((r) => r.comments.slice(-3).map((c) => `${r.subject}: ${c.text}`));
    return lines.length ? `The user's growth comments, which outrank other signals:\n${lines.join("\n")}` : "";
  }
}
