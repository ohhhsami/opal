// Growth: the maturity of a module or hatchling, and where it could go next.
import { z } from "zod";

export const STAGES = ["egg", "hatched", "fledgling", "flying", "soaring"] as const;
export type Stage = (typeof STAGES)[number];
/** What each stage is called wherever it is shown or told to an agent: an orb growing. The ids stay as stored. */
export const STAGE_NAMES: Record<Stage, string> = { egg: "Spark", hatched: "Orb", fledgling: "Pair", flying: "Orbit", soaring: "Network" };

export const DIMENSIONS = ["purposeFit", "dataCompleteness", "views", "inputEase", "automation", "freshness", "reliability"] as const;
export type Dimension = (typeof DIMENSIONS)[number];
/** What each bar is called. A hatchling is read on the same seven, under names that fit one. */
export const PART_NAMES: Record<"module" | "hatchling", Record<Dimension | "overall", string>> = {
  module: { overall: "Overall", purposeFit: "Fit", dataCompleteness: "Data", views: "Views", inputEase: "Input", automation: "Automation", freshness: "Fresh", reliability: "Reliable" },
  hatchling: { overall: "Overall", purposeFit: "Finishes", dataCompleteness: "Used", views: "Reach", inputEase: "Taught", automation: "On its own", freshness: "Fresh", reliability: "Reliable" },
};
export const Scores = z.strictObject(Object.fromEntries(DIMENSIONS.map((d) => [d, z.number().min(0).max(1)])) as Record<Dimension, z.ZodNumber>);
export type Scores = z.infer<typeof Scores>;

export const GrowthPath = z.strictObject({
  id: z.string(),
  title: z.string().max(60),
  why: z.string().max(240),
  unlocks: z.string().max(160),
  /** Observable evidence for the next maturity review, for model-written ideas. */
  check: z.string().min(1).max(240).optional(),
  /** Why the last attempt needs another try. Cleared when the owner starts it again. */
  issue: z.string().max(240).optional(),
  estTokens: z.number().int().nonnegative(),
  needs: z.array(z.enum(["user-input", "new-hatchling", "cloud", "new-block"])).default([]),
  status: z.enum(["suggested", "approved", "declined", "built"]).default("suggested"),
  /** What is asked of whoever does it when the owner presses Build. Left out, the title. */
  task: z.string().max(600).optional(),
  /** Who does it: Opal builds it, or the hatchling it is about does it as part of its job. */
  by: z.enum(["chief", "self"]).default("chief"),
});
export type GrowthPath = z.infer<typeof GrowthPath>;

export const GrowthRecord = z.strictObject({
  subject: z.string(),
  subjectKind: z.enum(["module", "hatchling"]),
  stage: z.enum(STAGES),
  scores: Scores,
  missing: z.array(z.strictObject({ what: z.string().max(160), evidence: z.string().min(1).max(240) })),
  paths: z.array(GrowthPath),
  comments: z.array(z.strictObject({ at: z.string(), path: z.string().nullable(), text: z.string().max(1000) })).default([]),
  reviewedAt: z.string(),
  basedOn: z.string(),
  fresh: z.boolean().default(false),
});
export type GrowthRecord = z.infer<typeof GrowthRecord>;

/** The stage is computed from the scores by fixed thresholds: the same scores always give the same stage. */
export function stageFor(scores: Scores, built: boolean): Stage {
  if (!built) return "egg";
  const mean = DIMENSIONS.reduce((s, d) => s + scores[d], 0) / DIMENSIONS.length;
  const floor = Math.min(...DIMENSIONS.map((d) => scores[d]));
  if (mean >= 0.85 && floor >= 0.6 && scores.automation >= 0.8) return "soaring";
  if (mean >= 0.7 && scores.purposeFit >= 0.7 && scores.reliability >= 0.6) return "flying";
  if (mean >= 0.45 && scores.purposeFit >= 0.4 && scores.dataCompleteness >= 0.3) return "fledgling";
  return "hatched";
}

/** What the next stage asks for and how far each part is from it. Read from the same thresholds as `stageFor`. */
export type StageGap = { part: Dimension | "overall"; have: number; want: number };
export function nextStage(scores: Scores, built: boolean): { stage: Stage; gaps: StageGap[] } | null {
  const now = stageFor(scores, built);
  if (now === "soaring" || !built) return null;
  const mean = DIMENSIONS.reduce((s, d) => s + scores[d], 0) / DIMENSIONS.length;
  const want: Record<string, [Stage, StageGap[]]> = {
    hatched: ["fledgling", [{ part: "overall", have: mean, want: 0.45 }, { part: "purposeFit", have: scores.purposeFit, want: 0.4 }, { part: "dataCompleteness", have: scores.dataCompleteness, want: 0.3 }]],
    fledgling: ["flying", [{ part: "overall", have: mean, want: 0.7 }, { part: "purposeFit", have: scores.purposeFit, want: 0.7 }, { part: "reliability", have: scores.reliability, want: 0.6 }]],
    flying: ["soaring", [{ part: "overall", have: mean, want: 0.85 }, { part: "automation", have: scores.automation, want: 0.8 }, ...DIMENSIONS.filter((d) => d !== "automation").map((d) => ({ part: d, have: scores[d], want: 0.6 }))]],
  };
  const [stage, all] = want[now]!;
  return { stage, gaps: all.filter((g) => g.have < g.want) };
}

/** Why a subject is at its stage, as short facts the detail view can show. */
export function stageReasons(scores: Scores): { dimension: Dimension; score: number }[] {
  return DIMENSIONS.map((dimension) => ({ dimension, score: scores[dimension] })).sort((a, b) => a.score - b.score);
}
