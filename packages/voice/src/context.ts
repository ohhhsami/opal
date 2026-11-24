// The silent context push: short, plain summaries of what changed on screen, with explicit corrections.
import type { Focus } from "@egg/schema";

export type ContextCard = { id: string; kind: string; title?: string };
export type Snapshot = {
  page?: string | null;
  view?: string | null;
  focus?: (Pick<Focus, "kind" | "label"> & Partial<Pick<Focus, "ref" | "source">>) | null;
  /** Labels of what is selected. */
  selection?: string[];
  cards?: ContextCard[];
};

export const CONTEXT_DELAY_MS = 1000;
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
  /** The screen changed. Sends one summary after things settle. */
  update(snapshot: Snapshot): void;
  /** The voice or drawer caused these parts of the state, so they are not news. */
  seen(part: Partial<Snapshot>): void;
  /** Send now, if anything is waiting. */
  flush(): void;
  /** Forget what was sent, so the next update describes everything. Use after a reconnect. */
  reset(): void;
  stop(): void;
};

type Timers = { set: (fn: () => void, ms: number) => unknown; clear: (handle: unknown) => void };
const realTimers: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };

/** Debounces snapshots and pushes the difference from what the voice was last told. */
export function contextPusher(push: (text: string) => void, options: { delayMs?: number; maxTokens?: number; timers?: Timers } = {}): ContextPusher {
  const { delayMs = CONTEXT_DELAY_MS, maxTokens = CONTEXT_MAX_TOKENS, timers = realTimers } = options;
  let sent: Snapshot | null = null;
  let latest: Snapshot | null = null;
  let timer: unknown = null;
  const cancel = () => {
    if (timer !== null) timers.clear(timer);
    timer = null;
  };
  const flush = () => {
    cancel();
    if (!latest) return;
    const text = describeChange(sent, latest, maxTokens);
    sent = latest;
    latest = null;
    if (text) push(text);
  };
  return {
    update(snapshot) {
      latest = snapshot;
      cancel();
      timer = timers.set(flush, delayMs);
    },
    seen(part) {
      if (sent) sent = { ...sent, ...part };
    },
    flush,
    reset() {
      sent = null;
    },
    stop: cancel,
  };
}
