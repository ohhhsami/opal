// What is waiting for the owner's yes or no, and which of it still needs a toast.
import type { Approval, Card, Proposal } from "@egg/schema";
import { getState, type Nav, setState } from "./state.ts";

export type Waiting = { key: string; kind: "proposal"; proposal: Proposal } | { key: string; kind: "choice"; card: Card } | { key: string; kind: "approval"; hatchling: string; approval: Approval };

/** How many proposals the open thread lists itself. */
export const THREAD_SHOWS = 3;
const KEY = "egg.waiting.dismissed";

/**
 * A toast is for what cannot be seen where the owner is. A proposal the open thread already lists needs none, nor
 * does a choice card while the canvas is open. What a cloud computer asks is only in its hatchling's sheet, so it
 * always gets one, first, until it is answered or runs out of time. One put away stays away.
 * `all` is what the bell collects: everything that waits, put away or not, seen elsewhere or not.
 */
export function waitingFor(s: { proposals: Proposal[]; cards: Card[]; approvals?: Record<string, Approval[]>; dismissed: string[]; nav: Pick<Nav, "chat" | "talk" | "to" | "stage"> }, now = Date.now(), all = false): Waiting[] {
  const gone = new Set(all ? [] : s.dismissed);
  const thread = !all && s.nav.chat && !s.nav.talk && !s.nav.to;
  const proposals = s.proposals.filter((p) => p.status === "waiting");
  const listed = new Set(thread ? proposals.slice(0, THREAD_SHOWS).map((p) => p.id) : []);
  const out: Waiting[] = [];
  for (const [hatchling, list] of Object.entries(s.approvals ?? {})) for (const a of list) if (a.status === "waiting" && Date.parse(a.expiresAt) > now) out.push({ key: a.id, kind: "approval", hatchling, approval: a });
  for (const p of proposals) if (!listed.has(p.id)) out.push({ key: p.id, kind: "proposal", proposal: p });
  if (all || s.nav.stage !== "open") for (const c of s.cards) if (c.kind === "choice" && c.content.question) out.push({ key: c.id, kind: "choice", card: c });
  return out.filter((w) => !gone.has(w.key));
}

/** What was put away is remembered across a reload, for as long as the thing still waits. */
export function loadDismissed(): void {
  try {
    const kept = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "[]") as string[];
    const s = getState();
    const still = new Set([...s.proposals.map((p) => p.id), ...s.cards.map((c) => c.id), ...Object.values(s.approvals).flat().map((a) => a.id)]);
    setState({ dismissed: kept.filter((k) => still.has(k)) });
  } catch { /* nothing kept */ }
}

export function dismiss(key: string): void {
  setState((s) => ({ dismissed: [...s.dismissed.filter((k) => k !== key), key].slice(-60) }));
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(getState().dismissed)); } catch { /* not kept */ }
}
