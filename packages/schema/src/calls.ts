// Phone calls with a hatchling: the engine's names, the limits, and what the worker tells the daemon about each
// call. Shared by the worker, which holds the calls, and the daemon, which keeps the ledger. Design: plan/40-calls.md.
import { z } from "zod";

/** The voice on a call. One setting: the worker's EGG_CALL_MODEL replaces it. */
export const CALL_MODEL = "gpt-live-1";
/** The model behind the voice that calls the tools, as in the page. */
export const CALL_HELPER_MODEL = "gpt-6-luna";

export const CALL_LIMITS = {
  /** A call with the owner. */
  ownerMs: 30 * 60_000,
  /** How long a call out rings. */
  ringMs: 40_000,
  /** A call to a contact: one message and its answer. */
  contactMs: 2 * 60_000,
  /** A caller has this long to give the pairing code. */
  pairingMs: 60_000,
  /** Calls in any 24 hours, in and out. */
  perDay: 40,
  /** Hatchlings ringing the owner, in any 24 hours. */
  ringsPerDay: 3,
  /** Lines kept for the owner while no call is live, and for how long. */
  kept: 5,
  keptMs: 24 * 3600_000,
} as const;

/** What a hatchling wants said when the owner picks up. `by` is its name. */
export const CallRing = z.strictObject({ hatchling: z.string().min(1).max(64), by: z.string().max(60).optional(), text: z.string().trim().min(1).max(600) });
export type CallRing = z.infer<typeof CallRing>;
export type CallRung = { ok: true; id: string } | { ok: false; error: string };

/**
 * One call, as the daemon reads it. `name` is who is at the other end. `seconds` is the voice time OpenAI billed,
 * and `helper` what the model behind the voice used.
 */
export type CallRecord = {
  id: string;
  dir: "in" | "out";
  who: "owner" | "contact";
  name: string;
  state: "ringing" | "live" | "ended";
  at: string;
  endedAt: string | null;
  seconds: number;
  model: string;
  helper: { model: string; input: number; output: number; cached: number } | null;
  /** Why it ended, in a word. */
  reason: string | null;
};
