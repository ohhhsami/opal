// App state that is not records: the definition, the stage, proposals, growth, activity and where the user is.
import { type Bubble, type Card, type Definition, emptyDefinition, type Focus, type GrowthRecord, type Proposal, type Run, type ThreadInfo } from "@egg/schema";
import { useSyncExternalStore } from "react";
import { HANDS_OFF, type HandsLive } from "./hands-live.ts";
import type { Act } from "./wisp/act.ts";

export type Overlay = null | "palette" | "timeline" | "settings" | "growth" | "hatchling" | "hands";
/**
 * `room` is the egg seen from outside: its modules and hatchlings as objects on the floor. `stage` open puts the
 * canvas where the page is. `chat` is the conversation thread, which opens only when asked for.
 */
export type Nav = { room: boolean; page: string | null; record: string | null; stage: "closed" | "open"; chat: boolean; overlay: Overlay; subject: string | null };

export type State = {
  ready: boolean;
  definition: Definition;
  commit: string | null;
  /** The conversation on screen, and the others there are. Each has its own bubbles and canvas. */
  thread: string | null;
  threads: ThreadInfo[];
  bubbles: Bubble[];
  cards: Card[];
  arrangement: string | null;
  /** Text streaming from a run, per hatchling, until its bubbles arrive. */
  live: Record<string, string>;
  proposals: Proposal[];
  growth: Record<string, GrowthRecord>;
  activity: Record<string, string | null>;
  running: Record<string, Run["status"]>;
  /** What each hatchling is doing right now, for its cursor. */
  acts: Record<string, Act & { at: number }>;
  toasts: { id: number; text: string }[];
  moment: { kind: "arrival" | "growth" | "first-launch"; object: string; key: string } | null;
  focus: Focus | null;
  nav: Nav;
  voice: boolean;
  cloud: boolean;
  hands: boolean;
  /** What the camera is doing, for the hands sheet. */
  handsLive: HandsLive;
};

let state: State = {
  ready: false, definition: emptyDefinition(), commit: null, thread: null, threads: [], bubbles: [], cards: [], arrangement: null, live: {}, proposals: [], growth: {}, activity: {}, running: {}, acts: {}, toasts: [],
  moment: null, focus: null, nav: { room: false, page: null, record: null, stage: "closed", chat: false, overlay: null, subject: null }, voice: false, cloud: false, hands: false, handsLive: HANDS_OFF,
};
const listeners = new Set<() => void>();

export const getState = (): State => state;
export function setState(patch: Partial<State> | ((s: State) => Partial<State>)): void {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  for (const l of listeners) l();
}
export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => select(state));
}

let toastId = 0;
export function toast(text: string): void {
  const id = ++toastId;
  setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, text: text.slice(0, 90) }] }));
  setTimeout(() => setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3600);
}

/** Navigation is movement: the shell reads these and travels. */
export function go(patch: Partial<Nav>): void {
  setState((s) => ({ nav: { ...s.nav, ...patch } }));
}
