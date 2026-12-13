// A suggestion (a nudge): what the heartbeat found worth the owner's attention (plan/32-heartbeat.md). It names the hatchlings it
// concerns, the first of them being the one that acts when the owner takes it.
import { z } from "zod";

/** How many nudges stand open at once. The heartbeat stops looking while this many wait. */
export const MAX_NUDGES = 3;

export const Suggestion = z.strictObject({
  id: z.string(),
  at: z.string(),
  /** `do`: the owner has something to do. `improve`: a hatchling could make the app better. */
  kind: z.enum(["do", "improve"]),
  /** At most about ten words. */
  title: z.string().max(90),
  /** One short line: what it rests on. */
  detail: z.string().max(200),
  /** The hatchlings it concerns. The first acts when it is taken. */
  hatchlings: z.array(z.string()).min(1).max(4),
  /** The button that takes it, one to three words. */
  label: z.string().max(24),
  /**
   * When the step is the owner's own: what they answer or look at. A proposal, an offer's choice (by its askId) or a
   * cloud approval comes up inside the nudge with its own answers; a page opens. No hatchling runs for it.
   */
  opens: z.strictObject({ kind: z.enum(["proposal", "choice", "approval", "page", "app"]), id: z.string() }).optional(),
});
export type NudgeTarget = NonNullable<z.infer<typeof Suggestion>["opens"]>;
export type Suggestion = z.infer<typeof Suggestion>;
