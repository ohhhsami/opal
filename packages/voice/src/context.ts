// The silent context push: short, plain summaries of what changed on screen, with explicit corrections.
// It goes out with the user's turn, never because the screen changed.
import type { Focus } from "@egg/schema";

export type ContextCard = { id: string; kind: string; title?: string };
export type Snapshot = {
  page?: string | null;
  view?: string | null;
  focus?: (Pick<Focus, "kind" | "label"> & Partial<Pick<Focus, "ref" | "source">>) | null;
  /** Labels of what is selected. */
  selection?: string[];
  cards?: ContextCard[];
  /** What the user has drawn by hand on the canvas, in a few words: "3 lines in red and blue". */
  drawing?: string | null;
};

export const CONTEXT_MAX_TOKENS = 300;
const CARD_LIST_MAX = 12;

/** A rough, safe token count for plain English. */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 3);

/** Plain words only: no markup, no brackets, no line breaks. */
const clean = (text: string | null | undefined, max = 60): string => {
  const s = (text ?? "").replace(/[<>{}[\]`*#|\\]/g, " ").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1).trim()}…` : s;
};

const few = (items: string[], max: number): string => {
  const shown = items.slice(0, max).join(", ");
  return items.length > max ? `${shown} and ${items.length - max} more` : shown;
};

function change(what: string, before: string, after: string, first: boolean): string | null {
  if (before === after) return null;
  if (first) return after ? `${what} is ${after}.` : null;
  if (!after) return `There is no ${what.replace(/^The /, "")} now. Before it was ${before}.`;
  return before ? `${what} is now ${after}. Before it was ${before}.` : `${what} is now ${after}.`;
}

const pointing = (f: Snapshot["focus"]): boolean => f?.source === "mouse" || f?.source === "hand";
const focusName = (f: Snapshot["focus"]): string => (f ? clean(f.label) : "");
const focusKey = (f: Snapshot["focus"]): string => (f ? (f.ref ?? `${f.kind}:${f.label}`) : "");

function focusChange(before: Snapshot["focus"], after: Snapshot["focus"], first: boolean): string | null {
  if (focusKey(before) === focusKey(after)) return null;
  const was = !first && before ? ` Before it was ${focusName(before)}.` : "";
  if (!after) return first ? null : `Nothing is focused now.${was}`;
  const kind = clean(after.kind, 24) || "item";
  if (pointing(after)) return `The user is ${first ? "" : "now "}pointing at the ${kind} ${focusName(after)}.${was}`;
  return `The focused ${kind} is ${first ? "" : "now "}${focusName(after)}.${was}`;
}

const cardName = (c: ContextCard): string => `${clean(c.title, 40) || "untitled"} (${clean(c.kind, 12)}, ${clean(c.id, 24)})`;

function cardChanges(before: ContextCard[], after: ContextCard[], first: boolean): string[] {
  if (first) return after.length ? [`Cards on the canvas: ${few(after.map(cardName), CARD_LIST_MAX)}.`] : [];
  const old = new Map(before.map((c) => [c.id, c]));
  const now = new Set(after.map((c) => c.id));
  const added = after.filter((c) => !old.has(c.id));
  const removed = before.filter((c) => !now.has(c.id));
  const renamed = after.filter((c) => old.has(c.id) && clean(old.get(c.id)!.title, 40) !== clean(c.title, 40));
  const out: string[] = [];
  if (added.length) out.push(`New on the canvas: ${few(added.map(cardName), CARD_LIST_MAX)}.`);
  if (removed.length) out.push(`Gone from the canvas: ${few(removed.map(cardName), CARD_LIST_MAX)}.`);
  for (const c of renamed.slice(0, 4)) out.push(`Card ${clean(c.id, 24)} is now titled ${clean(c.title, 40) || "untitled"}. Before it was ${clean(old.get(c.id)!.title, 40) || "untitled"}.`);
  return out;
}

/** What changed between two snapshots, as plain sentences. Null when nothing did. A null `before` describes everything. */
export function describeChange(before: Snapshot | null, after: Snapshot, maxTokens = CONTEXT_MAX_TOKENS): string | null {
  const first = !before;
  const b = before ?? {};
  const sentences = [
    change("The page", clean(b.page), clean(after.page), first),
    change("The view", clean(b.view), clean(after.view), first),
    focusChange(b.focus, after.focus, first),
    change("The selection", few((b.selection ?? []).map((s) => clean(s, 40)), 5), few((after.selection ?? []).map((s) => clean(s, 40)), 5), first),
    ...cardChanges(b.cards ?? [], after.cards ?? [], first),
    change("The user's drawing on the canvas", clean(b.drawing, 220), clean(after.drawing, 220), first),
  ].filter((s): s is string => !!s);
  let out = "";
  for (const s of sentences) {
    const next = out ? `${out} ${s}` : s;
    if (estimateTokens(next) > maxTokens) break;
    out = next;
  }
  return out || null;
}

export type ContextPusher = {
  /** The screen changed. Kept, not sent: a change on screen is never a reason for the voice to hear anything. */
  update(snapshot: Snapshot): void;
  /** The voice or drawer caused these parts of the state, so they are not news. */
  seen(part: Partial<Snapshot>): void;
  /** The user is taking a turn. Sends the difference from what the voice was last told, if there is one. */
  flush(): void;
  /** Forget what was sent, so the next flush describes everything. Use after a reconnect. */
  reset(): void;
  stop(): void;
};

/** Holds the newest snapshot and pushes the difference from what the voice was last told, only when asked. */
export function contextPusher(push: (text: string, snapshot: Snapshot) => void, options: { maxTokens?: number } = {}): ContextPusher {
  const { maxTokens = CONTEXT_MAX_TOKENS } = options;
  let sent: Snapshot | null = null;
  let latest: Snapshot | null = null;
  return {
    update(snapshot) {
      latest = snapshot;
    },
    seen(part) {
      if (sent) sent = { ...sent, ...part };
    },
    flush() {
      if (!latest) return;
      const text = describeChange(sent, latest, maxTokens);
      sent = latest;
      if (text) push(text, latest);
    },
    reset() {
      sent = null;
    },
    stop() {
      latest = null;
    },
  };
}
