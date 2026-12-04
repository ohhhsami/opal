// What the egg has used: tokens, voice time, and what they cost. Shared by the daemon that keeps the ledger
// and the app that shows it.

/** What the tokens went on. `think` is a turn that changed nothing in the app: an answer, or cards on the canvas. */
export const SPEND_KINDS = ["voice", "canvas", "build", "think", "routine", "review", "check", "cloud"] as const;
export type SpendKind = (typeof SPEND_KINDS)[number];

export const SPEND_PERIODS = ["day", "week", "month"] as const;
export type SpendPeriod = (typeof SPEND_PERIODS)[number];

/** `plan` is a subscription: nothing is charged per token, and the cost shown is what the API would have asked. */
export type SpendBilling = "plan" | "key";

/**
 * `tokens` is new work: input, output and cache writes. `cached` is cache reads, re-sent context, counted apart
 * and in the cost. `paid` was charged to a key. `plan` is the same sum at API rates for use a
 * subscription covered. `unpriced` is tokens whose price is not known, so they are in neither.
 */
export type SpendSum = { tokens: number; cached: number; seconds: number; paid: number; plan: number; unpriced: number };

/** One row of a breakdown. `id` is null when the entry has no value for that split. */
export type SpendRow = SpendSum & { id: string | null };

export const SPEND_SPLITS = ["hatchlings", "modules", "kinds", "models"] as const;
export type SpendSplit = (typeof SPEND_SPLITS)[number];

export type SpendReport = {
  period: SpendPeriod;
  total: SpendSum;
  /**
   * In order, oldest first: the hours of today, or the days of the week or month. `at` is when the bucket starts.
   * `parts` holds each breakdown of the bucket, so a bar can show what it is made of.
   */
  buckets: (SpendSum & { at: string; parts: Record<SpendSplit, SpendRow[]> })[];
  hatchlings: SpendRow[];
  modules: SpendRow[];
  kinds: (SpendSum & { id: SpendKind })[];
  models: SpendRow[];
};

export const emptySum = (): SpendSum => ({ tokens: 0, cached: 0, seconds: 0, paid: 0, plan: 0, unpriced: 0 });
