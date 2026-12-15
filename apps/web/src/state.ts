import type { ItemRef, PersonalPlace, SetupRequest, SetupTarget } from "@egg/schema";
// App state that is not records: the definition, the stage, proposals, growth, activity and where the user is.
import { type Approval, type ChannelCall, type OutMessage, type Bubble, type Card, type BoardItem, type Definition, type InkStroke, emptyDefinition, type Focus, type GrowthRecord, type Pin, type Proposal, type Suggestion, type Run, type TalkInfo, type DailyHandoff, type ThreadInfo, type CloudAgent, type OwnerRequest, type WorkItem, type CreatureDraft } from "@egg/schema";
import { useSyncExternalStore } from "react";
import { HANDS_OFF, type HandsLive } from "./hands-live.ts";
import type { Draft } from "./mini/drafts.ts";
import type { Raised } from "./stage/floor.ts";
import type { Showing } from "./stage/showing.ts";
import type { Act, Target } from "./wisp/act.ts";

export type Overlay = null | "palette" | "timeline" | "settings" | "growth" | "hatchling" | "hands" | "module" | "page" | "usage" | "file" | "board" | "chats" | "apps";
/**
 * `room` is the egg seen from outside: its modules and hatchlings as objects on the floor. `stage` open puts the
 * canvas where the page is. `chat` is the conversation thread, which opens only when asked for.
 */
/** A card that is still being written: its tool call's id, who is writing it, and what is known of it so far. */
export type PendingCard = { id: string; hatchling: string; kind?: string; title?: string; topic?: string; at: number };
/** `to` is the hatchling the line talks to, when it is not the first one. */
export type Nav = { setupTarget?: SetupTarget; personal?:PersonalPlace; personalSource?:ItemRef; fromScreen?: string; room: boolean; page: string | null; record: string | null; stage: "closed" | "open"; canvasTarget?: string; chat: boolean; overlay: Overlay; subject: string | null; to: string | null; talk: string | null };

export type State = {
  ready: boolean;
  definition: Definition;
  commit: string | null;
  /** The conversation on screen, and the others there are. Each has its own bubbles and canvas. */
  thread: string | null;
  threads: ThreadInfo[];
  handoff?: DailyHandoff;
  bubbles: Bubble[];
  /** Every conversation that is not a thread: with a helper, between hatchlings, or a group. */
  talks: TalkInfo[];
  /** What was said in each talk, once opened. */
  talkBubbles: Record<string, Bubble[]>;
  cards: Card[];
  /** What the owner has drawn by hand on the canvas. */
  ink: InkStroke[];
  /** Words, shapes, sections, tables, badges and stickers the owner put on the canvas. */
  items: BoardItem[];
  arrangement: string | null;
  /** Cards an agent has begun to write and not yet placed. Each holds a place on the canvas and shimmers there. */
  pending: PendingCard[];
  /** For a card that took over a placeholder: the placeholder it was, so the cursor that went there stays with it. */
  adopted: Record<string, string>;
  /** What helpers want to show on the canvas and the owner has not looked at yet, newest first. */
  showing: Showing[];
  /** Text streaming from a run, per hatchling, until its bubbles arrive. */
  live: Record<string, string>;
  liveVoice: Record<string, string | undefined>;
  proposals: Proposal[];
  setups: SetupRequest[];
  /** Pages kept at the top of the rail, the owner's first. */
  pins: Pin[];
  /** What the heartbeat raised and still waits, among the toasts that stay. */
  nudges: Suggestion[];
  /** What each hatchling's cloud computer is waiting on the owner for. */
  approvals: Record<string, Approval[]>;
  /** Messages to other people waiting for the owner's yes. */
  messages: OutMessage[];
  /** Who is in a phone booth in the room: writing through a channel, or being written to. */
  calls: ChannelCall[];
  /** A cloud helper needs a sign-in before it can run. */
  cloudAuth: { hatchling: string; agent: CloudAgent } | null;
  /** Hatchlings whose computer in the cloud is at work now. */
  computers: string[];
  /** Creatures a hatchling has written, on the turntable until the owner keeps them or lets them go. */
  creatureDrafts: CreatureDraft[];
  /** Counts the whiteboard's lines being written anew, so the room asks again. */
  boardLines: number;
  growth: Record<string, GrowthRecord>;
  activity: Record<string, string | null>;
  running: Record<string, Run["status"]>;
  /** Every run in flight, by hatchling: one may have several at once. `running` is what they come to. */
  runsOf: Record<string, Record<string, Run["status"]>>;
  /** Every piece of work in flight, by hatchling, and work just finished for a moment after (stage/work.ts). */
  work: Record<string, (WorkItem & { ended?: number })[]>;
  /** The run whose work the owner has open to watch, from its chip, or a request that is not done. */
  watching: string | null;
  /** What the owner asked in this conversation that is not done yet. */
  requests: OwnerRequest[];
  otherDecisions: OwnerRequest[];
  otherQuestions: Card[];
  /** Hatchlings without the floor that have something for the owner (stage/floor.ts). */
  raised: Record<string, Raised>;
  /** What each hatchling is doing right now, for its cursor. */
  acts: Record<string, Act & { at: number }>;
  /** When each hatchling's run in flight last used a tool, in ms. Gone when the run is over (orb/presence.ts). */
  doing: Record<string, number>;
  /** Pages, collections and views a run is writing, before they are part of the app. */
  drafts: Draft[];
  /** The work the mini window shows: something a hatchling is doing that is not on the screen in front of you. */
  mini: { hatchling: string; target: Target } | null;
  toasts: { id: number; text: string }[];
  /** Things waiting for the owner whose toast was put away. They still wait where they were raised. */
  dismissed: string[];
  /** Things the owner said they already answered some other way. They go from the toasts and the bell, and nothing is sent. */
  answered: string[];
  /** The bell is open: everything waiting is listed, put away or not. */
  bell: boolean;
  /** The work in flight is put away: its chips are hidden until its icon in the top bar is pressed again. Kept on this computer. */
  workHidden: boolean;
  moment: { kind: "arrival" | "growth" | "first-launch"; object: string; key: string } | null;
  /** Live arrivals waiting for the shell to take their riders, oldest first. */
  arrivals: { kind: "arrival"; object: string; key: string }[];
  focus: Focus | null;
  nav: Nav;
  voice: boolean;
  /** What hears the user: the hosted voice, or the ears on this computer. `hear` is the local words model. */
  ears: "live" | "local";
  hear: string;
  /** The model and voice the local ears answer aloud with. Null when they answer in text only. */
  speaks: { model: string; voice: string } | null;
  cloud: boolean;
  hands: boolean;
  /** What the camera is doing, for the hands sheet. */
  handsLive: HandsLive;
};

const WORK_HIDDEN = "egg.workHidden";
function workWasHidden(): boolean {
  try { return globalThis.localStorage?.getItem(WORK_HIDDEN) === "1"; } catch { return false; }
}
/** A private link asked from a card in the owner's chat opens on what waits (plan/52-private-links.md). */
function asksWaiting(): boolean {
  try { return new URLSearchParams(globalThis.location?.search ?? "").has("waiting"); } catch { return false; }
}
/** Puts the work in flight away, or brings it back. */
export function hideWork(hidden: boolean): void {
  setState(hidden ? { workHidden: true, watching: null } : { workHidden: false });
  try { if (hidden) localStorage.setItem(WORK_HIDDEN, "1"); else localStorage.removeItem(WORK_HIDDEN); } catch { /* this session only */ }
}

let state: State = {
  ready: false, definition: emptyDefinition(), commit: null, thread: null, threads: [], bubbles: [], talks: [], talkBubbles: {}, cards: [], ink: [], items: [], arrangement: null, pending: [], adopted: {}, showing: [], live: {}, liveVoice: {}, proposals: [], setups: [], pins: [], nudges: [], approvals: {}, messages: [], calls: [], cloudAuth: null, computers: [], creatureDrafts: [], boardLines: 0, growth: {}, activity: {}, running: {}, runsOf: {}, work: {}, watching: null, requests: [], otherDecisions: [], otherQuestions: [], raised: {}, acts: {}, doing: {}, drafts: [], mini: null, toasts: [], dismissed: [], answered: [], bell: asksWaiting(), workHidden: workWasHidden(),
  moment: null, arrivals: [], focus: null, nav: { room: true, page: null, record: null, stage: "closed", chat: false, overlay: null, subject: null, to: null, talk: null }, voice: false, ears: "live", hear: "", speaks: null, cloud: false, hands: false, handsLive: HANDS_OFF,
};
const listeners = new Set<() => void>();

export const getState = (): State => state;
export function setState(patch: Partial<State> | ((s: State) => Partial<State>)): void {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  for (const l of listeners) l();
}
/** Calls back after every change, for code outside the views. Returns how to stop. */
export const watchState = (l: () => void): (() => void) => { listeners.add(l); return () => listeners.delete(l); };
export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => select(state));
}

let toastId = 0;
export function toast(text: string): void {
  const id = ++toastId;
  setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, text: text.slice(0, 90) }] }));
  setTimeout(() => setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3600);
}

/** Picking a hatchling talks to it: the conversation opens and the line is ready, with words in it if given. */
export function talkTo(hatchling: string | null, text = "", fromScreen?: string): void {
  const to = hatchling && hatchling !== "h_first" ? hatchling : null;
  // Its conversation is kept from now on, so what it says while the thread is shut is not lost.
  if (to) setState((s) => (s.talkBubbles[`w.${to}`] ? {} : { talkBubbles: { ...s.talkBubbles, [`w.${to}`]: [] } }));
  go({ chat: true, overlay: null, talk: null, to, fromScreen });
  setTimeout(() => dispatchEvent(new CustomEvent("egg:talk", { detail: text })), 0);
}

/** Opens a talk. One with a helper is that helper's conversation, so the line talks to it. */
export function openTalk(id: string): void {
  const t = state.talks.find((x) => x.id === id);
  if (t?.kind === "helper") return talkTo(t.members[0] ?? null);
  go({ chat: true, overlay: null, to: null, talk: id });
}

/** Bringing the canvas forward dismisses the record that belonged to the previous surface. */
export function openCanvas(nav: Nav, target?: string): Nav {
  if (target) return { ...nav, stage: "open", canvasTarget: target, record: null, overlay: null };
  return nav.stage === "open" ? nav : { ...nav, stage: "open", record: null };
}

/** Navigation is movement: the shell reads these and travels. */
export function go(patch: Partial<Nav>): void {
  // Shutting the conversation leaves a talk between several. A helper keeps the floor until another is given it.
  setState((s) => {
    const nav = patch.stage === "open" ? openCanvas(s.nav, patch.canvasTarget) : s.nav;
    const movingPage = patch.page !== undefined && patch.page !== nav.page;
    return { nav: { ...nav, ...((patch.room || movingPage) && !patch.personal ? {personal:undefined,personalSource:undefined} : {}), fromScreen: undefined, ...(patch.overlay !== undefined ? { setupTarget: undefined } : {}), ...(movingPage ? { record: null } : {}), ...patch, ...(patch.stage === "closed" ? { canvasTarget: undefined } : {}), ...(patch.chat === false ? { talk: null } : {}) } };
  });
}
