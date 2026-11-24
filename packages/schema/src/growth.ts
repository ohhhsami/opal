// Growth: the maturity of a module or hatchling, and where it could go next.
import { z } from "zod";

export const STAGES = ["egg", "hatched", "fledgling", "flying", "soaring"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_NAMES: Record<Stage, string> = { egg: "Egg", hatched: "Hatched", fledgling: "Fledgling", flying: "Flying", soaring: "Soaring" };

export const DIMENSIONS = ["purposeFit", "dataCompleteness", "views", "inputEase", "automation", "freshness", "reliability"] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export const Scores = z.strictObject(Object.fromEntries(DIMENSIONS.map((d) => [d, z.number().min(0).max(1)])) as Record<Dimension, z.ZodNumber>);
export type Scores = z.infer<typeof Scores>;

export const GrowthPath = z.strictObject({
  id: z.string(),
  title: z.string().max(60),
  why: z.string().max(240),
  unlocks: z.string().max(160),
  estTokens: z.number().int().nonnegative(),
  needs: z.array(z.enum(["user-input", "new-hatchling", "cloud", "new-block"])).default([]),
  status: z.enum(["suggested", "approved", "declined", "built"]).default("suggested"),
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

/** Why a subject is at its stage, as short facts the detail view can show. */
export function stageReasons(scores: Scores): { dimension: Dimension; score: number }[] {
  return DIMENSIONS.map((dimension) => ({ dimension, score: scores[dimension] })).sort((a, b) => a.score - b.score);
}
