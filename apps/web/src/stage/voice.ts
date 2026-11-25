// The voice session in the page. The rest of the app talks to the engine contract, never to a vendor API.
import { bubbler, connectGptLive, contextPusher, type ContextPusher, PAGE_TOOLS, sameWords, sayer, type VoiceEvent, type VoiceSession, type VoiceStatus } from "@egg/voice";
import type { BoardItem, InkStroke } from "@egg/schema";
import { useSyncExternalStore } from "react";
import { post } from "../api.ts";
import { onFocus, whyOf } from "../focus.ts";
import { ask } from "../runtime.tsx";
import { getState, setState, toast, watchState } from "../state.ts";
import { chime } from "./chime.ts";
import { openEars } from "./ears.ts";
import { type Mouth, openMouth } from "./mouth.ts";
import { runTool } from "./tools.ts";

/** `held` is a reply the user is talking over, as far as it had been shown. Null when none is held. */
type Voice = { status: VoiceStatus | "off"; muted: boolean; draft: { user: string; hatchling: string }; speaking: boolean; listening: boolean; held: string | null };
let voice: Voice = { status: "off", muted: false, draft: { user: "", hatchling: "" }, speaking: false, listening: false, held: null };
let session: VoiceSession | null = null;
/** The ears on this computer, when they are what hears the user. They speak nothing: turns go to the thinker. */
let ears: { setMuted(muted: boolean): void; close(): Promise<void>; micLevel(): number } | null = null;
/** The voice the local ears answer with, when they speak. */
let mouth: Mouth | null = null;
let voiceOf: { stop(): void; cut(): void } | null = null;
let pusher: ContextPusher | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;
let stopFocus: (() => void) | null = null;
const listeners = new Set<() => void>();
const set = (patch: Partial<Voice>) => { voice = { ...voice, ...patch }; for (const l of listeners) l(); };
export const useVoice = (): Voice => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => voice);
export const voiceLive = () => voice.status === "live" || voice.status === "standby";
export const speechActive = () => voice.listening;
export const levels = () => ({ mic: session?.micLevel() ?? ears?.micLevel() ?? 0, out: session?.outLevel() ?? mouth?.level() ?? 0 });

// The voice is billed by the second. The service says how many seconds the session has used so far; the page
// passes on the difference, told apart by whether the voice was conversing or standing by, a few times a minute.
const onPage = () => { const n = getState().nav; return n.room ? null : n.page; };
let heard = 0;
const owed = { live: 0, standby: 0 };
function settle(): void {
  for (const mode of ["live", "standby"] as const) {
    const seconds = owed[mode];
    owed[mode] = 0;
    if (seconds > 0) void post("/api/spend", { kind: "voice", seconds, standby: mode === "standby", page: onPage() }).catch(() => undefined);
  }
}
function meter(seconds: number): void {
  // A new session counts from nothing again.
  if (seconds < heard) heard = 0;
  owed[voice.status === "standby" ? "standby" : "live"] += seconds - heard;
  heard = seconds;
  if (owed.live + owed.standby >= 15) settle();
}

/** The user's hand-drawn lines, in a few words. */
const drawingOf = (ink: InkStroke[], items: BoardItem[]): string | null => {
  const things = thingsOf(items);
  if (!ink.length) return things || null;
  const arrows = ink.filter((k) => k.arrow).length, lines = ink.length - arrows;
  const colours = [...new Set(ink.map((k) => k.colour))].map((c) => (c === "ink" ? "black" : c));
  return [lines ? `${lines} line${lines === 1 ? "" : "s"}` : "", arrows ? `${arrows} arrow${arrows === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ") + ` in ${colours.join(", ")}` + (things ? `; ${things}` : "");
};

/** What else the user put down, by name: sections by title, words and shapes by what they say, badges by number. */
function thingsOf(items: BoardItem[]): string {
  const said = (i: BoardItem) => (i.text ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  const count = (kind: BoardItem["kind"], one: string) => { const n = items.filter((i) => i.kind === kind).length; return n ? `${n} ${one}${n === 1 ? "" : "s"}` : ""; };
  return [
    ...items.filter((i) => i.kind === "section").map((i) => `section ${said(i) || "untitled"}`),
    ...items.filter((i) => (i.kind === "note" || i.kind === "text" || i.kind === "shape") && said(i)).slice(0, 8).map((i) => `${i.kind === "shape" ? i.shape ?? "box" : i.kind} "${said(i)}"`),
    count("table", "table"), count("badge", "numbered badge"), count("sticker", "sticker"),
  ].filter(Boolean).join(", ");
}

const snapshot = () => {
  const s = getState();
  return {
    page: s.nav.page && !s.nav.room ? s.definition.pages[s.nav.page]?.title ?? null : null,
    focus: s.focus ? { kind: s.focus.kind, label: s.focus.label, ref: s.focus.ref, source: s.focus.source } : null,
    selection: s.nav.record ? [s.nav.record] : [],
    // A note the user wrote has no title: its words are what it is called.
    cards: s.cards.map((c) => ({ id: c.id, kind: c.kind, title: c.content.title || (c.at ? c.content.text : undefined) })),
    drawing: drawingOf(s.ink, s.items),
  };
};

/** The screen changed. The page keeps the newest state and sends nothing: the voice hears it with the user's turn.
 *  A change while the user is speaking is part of that turn ("what is ... this"), so it goes at once. */
export function screenChanged(): void { pusher?.update(snapshot()); if (voice.listening) pusher?.flush(); }

/** The user is taking a turn, spoken or typed: now the voice learns what is on screen and what is pointed at. */
function turnStarts(): void { pusher?.update(snapshot()); pusher?.flush(); }

// Switching threads ends the session, so one thread's talk never leaks into another. A new one starts
// in the new thread once it has loaded, with that thread's last bubbles.
let reopen = false;
addEventListener("egg:thread", () => { if (session) { reopen = true; stopVoice(); } else if (ears) set({ held: null, draft: { user: "", hatchling: "" } }); });
addEventListener("egg:thread-loaded", () => { if (reopen) { reopen = false; void startVoice(); } });

/** Voice is on by default. Ending it with the cross keeps it off, on this device, until the mic is pressed. */
const OFF = "egg.voice.off";
let autoTried = false;
export function autoVoice(): void {
  if (autoTried || session || ears || !getState().voice || localStorage.getItem(OFF)) return;
  autoTried = true;
  const go = () => { removeEventListener("pointerdown", go, true); removeEventListener("keydown", go, true); if (!session && !ears && !localStorage.getItem(OFF)) void startVoice(); };
  // With the microphone already allowed it starts at once; otherwise at the first touch, so the browser
  // asks for the microphone, and plays the voice, in answer to something the user did.
  void navigator.permissions?.query({ name: "microphone" as PermissionName }).then((p) => p.state, () => "prompt").then((state) => {
    if (state === "granted" || navigator.userActivation?.hasBeenActive) go();
    else if (state !== "denied") { addEventListener("pointerdown", go, true); addEventListener("keydown", go, true); }
  });
}

/** The user ends the voice: it stays off until they turn it on again. */
export function endVoice(): void { localStorage.setItem(OFF, "1"); stopVoice(); }

/** A reply is in flight while the first hatchling's run is writing, or while it is still being said. A run waiting on a question is not one. */
const replying = () => ["running", "checking"].includes(getState().running.h_first ?? "") || !!mouth?.busy();

/**
 * Says the first hatchling's reply aloud as it is written, a sentence at a time. Something it says that was never
 * written a piece at a time, such as "I ran out of budget", is said when it lands in the thread.
 */
function saying(m: Mouth): { stop(): void; cut(): void } {
  const feed = sayer();
  /** Set when the user spoke over a reply: the rest of it, still arriving until its run stops, is not said. */
  let skip = false;
  let live = getState().live.h_first ?? "";
  let bubbles = getState().bubbles;
  const say = (list: string[]) => { for (const s of list) m.say(s); };
  const stop = watchState(() => {
    const s = getState();
    const now = s.live.h_first ?? "";
    if (now !== live) {
      live = now;
      if (skip) { if (!now) { skip = false; feed.end(); } }
      else say(now ? feed.push(now) : feed.end());
    }
    if (s.bubbles !== bubbles) {
      const known = new Set(bubbles.map((b) => b.id));
      bubbles = s.bubbles;
      for (const b of bubbles) {
        if (known.has(b.id) || Date.now() - Date.parse(b.at) > 5000) continue;
        // The user's turn starts a new reply: what was said before it no longer counts.
        if (b.who === "user") feed.reset();
        else if (!b.mark && !b.talk && (b.hatchling ?? "h_first") === "h_first" && !sameWords(b.text.replace(/…$/, ""), feed.given())) say(feed.push(`${b.text}\n`));
      }
    }
  });
  return { stop() { stop(); feed.reset(); }, cut() { m.stop(); if (live) skip = true; else feed.end(); } };
}

/** The local ears: what is said goes to the thinker after a pause, and talking over a reply holds it. */
async function startEars(): Promise<void> {
  try {
    ears = await openEars({
      // With a voice, the mark is what has been said. Without one, what has been written.
      replying, shown: () => (mouth ? mouth.said() : getState().live.h_first ?? ""),
      onEvent: (e) => {
        if (e.type === "status") { if (e.status === "live") chime(); if (e.status !== "closed") set({ status: e.status }); }
        else if (e.type === "listening") set({ listening: e.on });
        else if (e.type === "draft") set({ draft: { user: e.text, hatchling: "" } });
        else if (e.type === "hold") { mouth?.pause(); set({ held: mouth ? getState().live.h_first ?? "" : e.mark }); }
        else if (e.type === "release") { mouth?.resume(); set({ held: null }); }
        else if (e.type === "turn") {
          ask(e.text, undefined, undefined, e.heard);
          // A reply that was spoken over stays held until it has really stopped, so none of it shows again.
          if (e.heard === undefined) return set({ held: null });
          voiceOf?.cut();
          const until = Date.now() + 8000;
          const t = setInterval(() => { if (!getState().live.h_first || Date.now() > until || !ears) { clearInterval(t); set({ held: null }); } }, 100);
        }
        else if (e.type === "error") toast(e.message);
      },
    }, getState().hear, () => mouth?.recent() ?? "");
    // The voice loads behind the ears: listening does not wait for it.
    const speaks = getState().speaks;
    const mine = ears;
    if (speaks) void openMouth(speaks.model, speaks.voice, (on) => set({ speaking: on })).then((m) => { if (ears !== mine) return m.close(); mouth = m; voiceOf = saying(m); }, (e: Error) => toast(e.message));
  } catch (e) {
    ears = null;
    set({ status: "off" });
    toast((e as Error).name === "NotAllowedError" ? "Allow the microphone to talk" : (e as Error).message);
  }
}

export async function startVoice(): Promise<void> {
  if (session || ears || voice.status === "connecting") return;
  if (!getState().voice) { toast("Add an OpenAI key in settings"); return; }
  localStorage.removeItem(OFF);
  set({ status: "connecting" });
  if (getState().ears === "local") return startEars();
  const grouper = bubbler();
  const done = (list: { who: "user" | "hatchling"; text: string }[]) => { for (const b of list) void post("/api/bubbles", { who: b.who, text: b.text, hatchling: b.who === "hatchling" ? "h_first" : undefined }).catch(() => undefined); };
  const drafts = () => set({ draft: { user: grouper.draft("user"), hatchling: grouper.draft("hatchling") } });
  const recent = getState().bubbles.slice(-12).map((b) => ({ role: b.who === "user" ? ("user" as const) : ("assistant" as const), text: b.text }));
  try {
    session = await connectGptLive({
      sessionUrl: "/api/voice/session", tools: PAGE_TOOLS, onToolCall: runTool, resume: recent,
      onUsage: (u) => meter(u.seconds),
      onBackendUsage: (u) => void post("/api/spend", { kind: "canvas", ...u, page: onPage() }).catch(() => undefined),
      onEvent: (e: VoiceEvent) => {
        if (e.type === "status") { const was = voice.status; set({ status: e.status }); if (e.status === "live") { if (was === "connecting" || was === "reconnecting") chime(); pusher?.reset(); screenChanged(); } if (e.status === "closed") stopVoice(); }
        else if (e.type === "user") { done(grouper.push("user", e.delta, Date.now())); drafts(); }
        else if (e.type === "assistant") { done(grouper.push("hatchling", e.delta, Date.now())); drafts(); }
        else if (e.type === "listening") { if (e.on) turnStarts(); set({ listening: e.on }); }
        else if (e.type === "speaking") set({ speaking: e.on });
        else if (e.type === "error" && e.fatal) toast(e.message);
      },
    });
    let whyTold: string | null = null;
    pusher = contextPusher((text, shot) => {
      // "What is this?" is answered from the reason recorded for the target, told once per target.
      const ref = shot.focus?.ref ?? null;
      const why = ref && ref !== whyTold ? whyOf(ref) : null;
      whyTold = ref;
      session?.pushContext(why ? `${text} "${shot.focus!.label}" is there because: ${why}`.slice(0, 1200) : text);
    });
    ticker = setInterval(() => { const closed = grouper.tick(Date.now()); if (closed.length) { done(closed); drafts(); } }, 300);
    // "This", "that" and "here" resolve to the focus signal, as it stands when the user speaks.
    stopFocus = onFocus(() => screenChanged());
    set({ status: "live" });
  } catch (e) {
    session = null;
    set({ status: "off" });
    toast((e as Error).message);
  }
}

export function stopVoice(): void {
  settle();
  heard = 0;
  const s = session;
  session = null;
  pusher?.stop(); pusher = null;
  stopFocus?.(); stopFocus = null;
  if (ticker) clearInterval(ticker);
  const e = ears;
  ears = null;
  set({ status: "off", draft: { user: "", hatchling: "" }, speaking: false, listening: false, held: null });
  void s?.close().catch(() => undefined);
  void e?.close().catch(() => undefined);
  voiceOf?.stop(); voiceOf = null;
  mouth?.close(); mouth = null;
}

/** The setting changed: what hears the user is swapped, if anything was listening. */
export function voiceChanged(): void {
  const on = !!session || !!ears;
  stopVoice();
  if (on && getState().voice) void startVoice();
}

export function setMuted(muted: boolean): void { session?.setMuted(muted); ears?.setMuted(muted); set({ muted }); }

/** You can always type instead of speaking. Typed and spoken turns behave the same. */
export function sendTurn(text: string): void {
  if (session && voiceLive()) { void post("/api/bubbles", { who: "user", text }).catch(() => undefined); turnStarts(); session.sendText(text); }
  else ask(text);
}

/** Results from the thinker: one sentence for the voice to say. The hatchling says done only once it is confirmed. */
export function thinkerSaid(text: string): void { if (session && voiceLive()) session.say(text); }

/** An answer to a choice card: to the daemon if a run asked, else to the voice as the user's turn. */
export function answer(askId: string, option: string): void {
  if (askId.startsWith("local_")) {
    setState((s) => ({ cards: s.cards.filter((c) => c.content.askId !== askId) }));
    sendTurn(option);
  } else void post("/api/answer", { askId, option });
}
