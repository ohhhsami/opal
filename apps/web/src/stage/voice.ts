// The voice session in the page. The rest of the app talks to the engine contract, never to a vendor API.
import { bubbler, connectGptLive, contextPusher, type ContextPusher, PAGE_TOOLS, sameWords, sayer, setVoiceTone, type VoiceEvent, type VoiceSession, type VoiceStatus } from "@egg/voice";
import { isDialogue, type BoardItem, type Bubble, type InkStroke, type VoiceCue, VOICE_CUES, toneOf } from "@egg/schema";
import { useSyncExternalStore } from "react";
import { post } from "../api.ts";
import { onFocus, whyOf } from "../focus.ts";
import { ask } from "../runtime.tsx";
import { getState, setState, toast, watchState } from "../state.ts";
import { voiceHandoff } from "./voice-handoff.ts";
import { chime } from "./chime.ts";
import { currentLocalReply, endLocalReply, startLocalReply } from "./local-reply.ts";
import { earlyCue } from "./early-cue.ts";
import { openEars } from "./ears.ts";
import { floor, named, nameOf } from "./floor.ts";
import { type Mouth, openMouth } from "./mouth.ts";
import { hostedHandoff } from "./hosted-handoff.ts";

/** `held` is a reply the user is talking over, as far as it had been shown. Null when none is held.
 *  `saying` while the voice on this computer is saying a reply, and `saidAt` when it last finished one.
 *  `fetched` is how much of what hears is here while it starts, 0 to 1. Null when that is not known.
 *  `failed` is why the voice went off by itself, until it is started again or ended by hand. Null when it did not. */
type Voice = { status: VoiceStatus | "off"; muted: boolean; draft: { user: string; hatchling: string }; speaking: boolean; listening: boolean; held: string | null; saying: boolean; saidAt: number; fetched: number | null; failed: string | null; warning: string | null; audioWarning: string | null };
let voice: Voice = { status: "off", muted: false, draft: { user: "", hatchling: "" }, speaking: false, listening: false, held: null, saying: false, saidAt: 0, fetched: null, failed: null, warning: null, audioWarning: null };
/** The voice went off by itself: the reason is said once, and stays on the line until the next start. */
const fail = (why: string) => { const said = why.charAt(0).toUpperCase() + why.slice(1); set({ failed: said }); toast(said); };
let session: VoiceSession | null = null;
/** The ears on this computer, when they are what hears the user. They speak nothing: turns go to the thinker. */
let ears: { setMuted(muted: boolean): void; close(): Promise<void>; micLevel(): number; bands(into: Float32Array): void } | null = null;
/** The voice the local ears answer with, when they speak. */
let mouth: Mouth | null = null;
let cue: ReturnType<typeof earlyCue> | null = null;
let localController: AbortController | null = null;
let voiceOf: { stop(): void; cut(): void } | null = null;
let pusher: ContextPusher | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;
let stopFocus: (() => void) | null = null;
/** Counts starts and stops. A start that resolves after a stop, or after a newer start, closes what it opened. */
let gen = 0;
const listeners = new Set<() => void>();
const set = (patch: Partial<Voice>) => { voice = { ...voice, ...patch }; for (const l of listeners) l(); };
export const useVoice = (): Voice => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => voice);
/** The voice as it stands, and a call back on every change, for code outside the views. */
export const voiceNow = (): Voice => voice;
export const watchVoice = (l: () => void): (() => void) => { listeners.add(l); return () => listeners.delete(l); };
export const voiceLive = () => voice.status === "live" || voice.status === "standby";
export const levels = () => ({ mic: session?.micLevel() ?? ears?.micLevel() ?? 0, out: session?.outLevel() ?? mouth?.level() ?? 0 });
/** How loud the microphone or the voice is at each of BANDS pitches (@egg/voice bands.ts), into `into`. */
export function bands(which: "mic" | "out", into: Float32Array): void {
  if (session) session.bands(which, into);
  else if (which === "mic" && ears) ears.bands(into);
  else if (which === "out" && mouth) mouth.bands(into);
  else into.fill(0);
}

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
// in the new thread once it has loaded, with that thread's last bubbles. What the old one is saying is not
// cut: it stops hearing, finishes the words it is on, and fades.
let reopen = false;
addEventListener("egg:thread", () => { if (session) { reopen = true; stopVoice(true); } else if (ears) { scopeVersion++; cue?.cancel(); handoff.clear(); endLocalReply(); voiceOf?.cut(); set({ held: null, draft: { user: "", hatchling: "" } }); } });

/** How long a session let go of may go on saying what it was saying, the silence that means it is done, and its fade. */
const SAY_OUT_MS = 10_000, QUIET_MS = 600, FADE_MS = 800;
/** A session let go of while it speaks: deaf and unheeded, it is closed once it falls quiet, or fades out at the limit. */
async function sayOut(s: VoiceSession): Promise<void> {
  s.setMuted(true);
  const start = Date.now();
  let loud = start;
  while (Date.now() - start < SAY_OUT_MS && Date.now() - loud < QUIET_MS) {
    if (s.outLevel() > 0.06) loud = Date.now();
    await new Promise((r) => setTimeout(r, 80));
  }
  await s.close({ fadeMs: FADE_MS });
}
addEventListener("egg:thread-loaded", () => { if (reopen) { reopen = false; void startVoice(); } });

/** Voice is on by default. Choosing End voice keeps it off, on this device, until the mic is pressed. */
const OFF = "egg.voice.off";
let autoTried = false;
export function autoVoice(): void {
  if (autoTried || session || ears || !getState().voice || localStorage.getItem(OFF)) return;
  autoTried = true;
  const go = (event?: Event) => {
    removeEventListener("pointerdown", go, true);
    removeEventListener("keydown", go, true);
    if (session || ears || voice.status === "connecting" || localStorage.getItem(OFF)) return;
    // Space that starts the microphone must not also mute it on the same keydown.
    if (event instanceof KeyboardEvent && event.key === " " && event.target === document.body) event.preventDefault();
    void startVoice();
  };
  // With the microphone already allowed it starts at once; otherwise at the first touch, so the browser
  // asks for the microphone, and plays the voice, in answer to something the user did.
  void navigator.permissions?.query({ name: "microphone" as PermissionName }).then((p) => p.state, () => "prompt").then((state) => {
    if (state === "granted" || navigator.userActivation?.hasBeenActive) go();
    else if (state !== "denied") { addEventListener("pointerdown", go, true); addEventListener("keydown", go, true); }
  });
}

/** The user ends the voice: it stays off until they turn it on again. */
export function endVoice(): void { localStorage.setItem(OFF, "1"); stopVoice(); set({ failed: null }); }

/** The hatchling that is heard and answered aloud: the one with the floor. */
const speaker = (): string => floor() ?? "h_first";
// The voice wears the tone of the hatchling that has the floor, whichever voice speaks.
watchState(() => setVoiceTone(toneOf(getState().definition?.hatchlings?.[speaker()])));
const handoff = voiceHandoff();
const conversation = () => JSON.stringify([getState().thread, getState().nav.talk, floor()]);
let handoffScope = conversation();
let scopeVersion = 0;
const hosted = hostedHandoff(handoff, giveFloor);
watchState(() => {
  const scope = conversation();
  if (scope === handoffScope) return;
  cue?.cancel();
  handoffScope = scope;
  scopeVersion++;
  handoff.clear();
  if (session) describeSpeaker();
});

function describeSpeaker(): void {
  const d = getState().definition, who = floor();
  if (!who || who === "h_first") {
    session?.instruct("The owner is talking with Opal. Take their turns yourself.");
    return;
  }
  session?.instruct(`You are speaking as ${nameOf(d, who)} (${who}), whose job is ${d.hatchlings[who]?.job}. For a clear topic mismatch, use offer_handoff before acting. Read its invitation aloud and wait. Send the owner's next words to answer_handoff. Otherwise use this helper for ask_thinker.`);
}

const NOTHING: Bubble[] = [];
/** What the speaker has said to the owner: the thread for Opal, its own conversation for a helper. */
const saidBy = (who: string): Bubble[] => (who === "h_first" ? getState().bubbles : getState().talkBubbles[`w.${who}`] ?? NOTHING);

/** A reply is in flight while the speaker's run is writing, or while it is still being said. A run waiting on a question is not one. */
const replying = () => !!mouth?.busy() || (getState().work[speaker()] ?? []).some(w => !w.ended && isDialogue(w) && (w.status === "running" || w.status === "checking"));

/**
 * Says the reply of the hatchling with the floor aloud as it is written, a sentence at a time. Something it says that was never
 * written a piece at a time, such as "I ran out of budget", is said when it lands in the thread.
 */
function saying(m: Mouth): { stop(): void; cut(): void } {
  const feed = sayer();
  /** Set when the user spoke over a reply: the rest of it, still arriving until its run stops, is not said. */
  let skip = false;
  let who = speaker();
  let talk = getState().nav.talk;
  let live = getState().live[who] ?? "";
  let bubbles = saidBy(who);
  const say = (list: string[]) => { for (const s of list) m.say(s); };
  // A last sentence has no space after it to show it is over. A moment with nothing more written does.
  let lull: ReturnType<typeof setTimeout> | null = null;
  const stop = watchState(() => {
    const s = getState();
    // The floor went to another hatchling: the one before stops being said, and the new one is said from here on.
    if (speaker() !== who || s.nav.talk !== talk) { who = speaker(); talk = s.nav.talk; endLocalReply(); m.stop(); feed.reset(); skip = false; live = s.live[who] ?? ""; bubbles = saidBy(who); if (lull) clearTimeout(lull); lull = null; return; }
    const now = s.liveVoice[who] ? "" : s.live[who] ?? "";
    if (now !== live) {
      live = now;
      if (skip) { if (!now) { skip = false; feed.end(); } }
      else say(now ? feed.push(now) : feed.end());
      if (lull) clearTimeout(lull);
      lull = now && !skip ? setTimeout(() => { if (!skip) say(feed.settle()); }, 700) : null;
    }
    if (saidBy(who) !== bubbles) {
      const known = new Set(bubbles.map((b) => b.id));
      bubbles = saidBy(who);
      for (const b of bubbles) {
        if (known.has(b.id) || Date.now() - Date.parse(b.at) > 5000) continue;
        // The user's turn ends the reply before it: what is left of that is not said, nor counted.
        if (!isDialogue(b) || b.voiceTurn) continue;
        if (b.who === "user") { cue?.cancel(); endLocalReply(); m.stop(); if (live) skip = true; feed.reset(); }
        else if (!b.mark && (b.hatchling ?? "h_first") === who && !sameWords(b.text.replace(/…$/, ""), feed.given())) say(feed.push(`${b.text}\n`));
      }
    }
  });
  return { stop() { stop(); if (lull) clearTimeout(lull); feed.reset(); }, cut() { if (lull) clearTimeout(lull); m.stop(); if (live) skip = true; else feed.end(); } };
}

// One window listens. Two would each hear the user and send each turn twice, in two transcriptions. The newest
// start takes the microphone; a window it was taken from starts again when the user comes back to it.
const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("egg.voice") : null;
let yielded = false;
const taken = () => channel?.postMessage("taken");
channel?.addEventListener("message", (e) => {
  if (e.data !== "taken" || (!session && !ears && voice.status !== "connecting")) return;
  stopVoice();
  yielded = true;
});
addEventListener("focus", () => { if (yielded && !localStorage.getItem(OFF)) void startVoice(); });

/** Goes to the thinker with every spoken turn: the words came from a transcriber, which gets names and terms wrong. */
const MISHEARD = "This turn was spoken, and transcribed on this computer. The transcriber mishears names, rare words and technical terms. Read it for what was most likely said: match names against the workspace data and this thread before taking a strange word as given. Ask only when a wrong guess would change something that matters.";
/** One submission starts both the authoritative task and the optional short voice response. */
function submitLocal(text: string, who: string, heard?: string, receipt?: VoiceCue): void {
  voiceOf?.cut();
  const s = getState();
  if (!mouth || !s.speaks || !s.thread) {
    void ask(text, MISHEARD, who, heard);
    return;
  }
  const turn = { receipt, id: crypto.randomUUID(), thread: s.thread, page: s.nav.room ? "@room" : s.nav.page ?? "", focus: s.focus?.label ?? "", record: s.nav.record ?? "" };
  const reply = startLocalReply(turn.id, mouth, () => { void post("/api/voice/heard/" + turn.id).catch(() => undefined); }, receipt);
  const note = MISHEARD + (receipt ? " The user already heard: " + VOICE_CUES[receipt].text : "") + " Answer directly. The fast voice may already have answered from the recent conversation. Skip acknowledgments, restatements and progress narration. Give the result when confirmed, or the question or problem that needs the owner. If you must correct a spoken fact, begin with Correction.";
  void ask(text, note, who, heard, undefined, undefined, turn).then(r => {
    if (currentLocalReply() === turn.id && speaker() === who && getState().thread === turn.thread) reply.offer(r?.line ?? null);
  });
}

/** A spoken offer is owned by this conversation and is consumed before a named call or ordinary turn. */
async function localTurn(text: string, heard: string | undefined, valid: () => boolean, receipt?: VoiceCue): Promise<void> {
  const s = getState(), from = speaker();
  const answer = handoff.answer(text, s.definition);
  if (answer) {
    endLocalReply(); voiceOf?.cut(); set({ held: null });
    if (answer.to && answer.request) {
      giveFloor(answer.to);
      submitLocal(answer.request.text, answer.to);
      mouth?.say(`It’s ${nameOf(s.definition, answer.to)}.`);
    } else mouth?.say(`You’re still with ${nameOf(s.definition, from)}.`);
    return;
  }
  const call = named(text, s.definition);
  if (call) {
    endLocalReply(); giveFloor(call.hatchling); voiceOf?.cut(); set({ held: null });
    if (call.rest) submitLocal(call.rest, call.hatchling);
    return;
  }
  if (floor() && from !== "h_first" && !(s.work[from] ?? []).some(w => !w.ended && isDialogue(w) && w.status === "waiting")) {
    const previous = saidBy(from).filter(isDialogue).slice(-2).map(b => b.text).join("\n");
    const { target } = await post<{ target: string | null }>("/api/voice/topic", { from, text, previous }).catch(() => ({ target: null }));
    if (!valid()) return;
    if (target) {
      const line = handoff.offer(getState().definition, from, target, { text });
      if (line) {
        endLocalReply(); voiceOf?.cut(); set({ held: null });
        toast(line); mouth?.say(line);
        return;
      }
    }
  }
  submitLocal(text, from, heard, receipt);
  if (heard === undefined) return set({ held: null });
  const until = Date.now() + 8000;
  const t = setInterval(() => { if (!getState().live[from] || Date.now() > until || !ears) { clearInterval(t); set({ held: null }); } }, 100);
}

/** A refused microphone in Egg's words. Anything else as it was said. */
const micOr = (e: Error): string => (e.name === "NotAllowedError" ? "Allow the microphone to talk" : e.message);

/** The local ears: what is said goes to the thinker after a pause, and talking over a reply holds it. */
async function startEars(mine: number): Promise<void> {
  const controller = new AbortController();
  localController = controller;
  let turns = Promise.resolve();
  try {
    const eligible = () => mine === gen && !!mouth && !!getState().speaks && !voice.muted && !handoff.pending() && !replying();
    cue = earlyCue({
      decide: async text => eligible() && !named(text, getState().definition)
        ? (await post<{ cue: VoiceCue | null }>("/api/voice/cue", { text, previous: saidBy(speaker()).findLast(isDialogue)?.text })).cue : null,
      play: id => eligible() && !!mouth?.cue(id),
      stop: () => mouth?.stopCue(),
    });
    const opened = await openEars({
      onPause: () => { if (mine === gen) cue?.pause(); },
      // With a voice, the mark is what has been said. Without one, what has been written.
      replying: () => !handoff.pending() && replying(), shown: () => (mouth ? mouth.said() : getState().live[speaker()] ?? ""),
      onEvent: (e) => {
        if (mine !== gen) return;
        if (e.type === "status") { if (e.status === "live") chime(); if (e.status !== "closed") set({ status: e.status }); }
        else if (e.type === "listening") { mouth?.hush(e.on); if (e.on) cue?.start(); set({ listening: e.on }); }
        else if (e.type === "draft") { cue?.draft(e.text); set({ draft: { user: e.text, hatchling: "" } }); }
        else if (e.type === "hold") { mouth?.pause(); set({ held: mouth ? getState().live[speaker()] ?? "" : e.mark }); }
        else if (e.type === "release") { mouth?.resume(); set({ held: null }); }
        else if (e.type === "turn") {
          const receipt = cue?.finish();
          const scope = scopeVersion;
          const invited = handoff.pending();
          const valid = () => mine === gen && scope === scopeVersion;
          turns = turns.then(() => {
            if (!valid()) return;
            if (!invited) handoff.clear();
            return localTurn(e.text, e.heard, valid, receipt);
          }).catch((err: Error) => toast(err.message));
        }
        else if (e.type === "warning") set({ warning: e.message });
        else if (e.type === "error") { if (e.fatal) { fail(e.message); stopVoice(); } else toast(e.message); }
      },
    }, getState().hear, () => mouth?.recent() ?? "", (share) => { if (mine === gen && voice.status === "connecting") set({ fetched: share }); }, controller.signal);
    if (mine !== gen) return void opened.close().catch(() => undefined);
    ears = opened;
    opened.setMuted(voice.muted);
    taken();
    // The voice loads behind the ears: listening does not wait for it.
    const speaks = getState().speaks;
    const audioWarning = (message: string | null) => {
      if (mine === gen && message !== voice.audioWarning) set({ audioWarning: message });
    };
    if (speaks) void openMouth(speaks.model, speaks.voice, (on, busy) => {
      if (mine === gen) set({ speaking: on, saying: busy, saidAt: voice.saying && !busy ? Date.now() : voice.saidAt });
    }, audioWarning, controller.signal).then(m => {
      if (ears !== opened) return m.close();
      mouth = m;
      voiceOf = saying(m);
      const invitation = handoff.invitation();
      if (invitation) m.say(invitation);
    }, (e: Error) => audioWarning(e.message));
  } catch (e) {
    if (mine !== gen) return;
    ears = null;
    set({ status: "off" });
    fail(micOr(e as Error));
  }
}

export async function startVoice(): Promise<void> {
  if (session || ears || voice.status === "connecting") return;
  if (!getState().voice) { toast("Add an OpenAI key in settings"); return; }
  localStorage.removeItem(OFF);
  yielded = false;
  const mine = ++gen;
  set({ status: "connecting", fetched: null, failed: null });
  if (getState().ears === "local") return startEars(mine);
  const grouper = bubbler();
  const done = (list: { who: "user" | "hatchling"; text: string }[]) => { for (const b of list) void post("/api/bubbles", { who: b.who, text: b.text, hatchling: b.who === "hatchling" ? "h_first" : undefined }).catch(() => undefined); };
  const drafts = () => set({ draft: { user: grouper.draft("user"), hatchling: grouper.draft("hatchling") } });
  const recent = getState().bubbles.filter(b => isDialogue(b) && !b.mark).slice(-12).map((b) => ({ role: b.who === "user" ? ("user" as const) : ("assistant" as const), text: b.text }));
  try {
    const opened = await connectGptLive({
      sessionUrl: "/api/voice/session", tools: PAGE_TOOLS, onToolCall: (name, args) => mine === gen ? hosted.tool(name, args) : Promise.reject(new Error("Voice session ended")), resume: recent,
      onUsage: (u) => meter(u.seconds),
      onBackendUsage: (u) => void post("/api/spend", { kind: "canvas", ...u, page: onPage() }).catch(() => undefined),
      onEvent: (e: VoiceEvent) => {
        if (mine !== gen) return;
        // A start that fails closes too, with no session yet. That one is left to the catch below, which says why.
        if (e.type === "status") { const was = voice.status; set({ status: e.status }); if (e.status === "live") { if (was === "connecting" || was === "reconnecting") chime(); describeSpeaker(); pusher?.reset(); screenChanged(); } if (e.status === "closed" && session) stopVoice(); }
        else if (e.type === "user") { hosted.heard(e.delta); done(grouper.push("user", e.delta, Date.now())); drafts(); }
        else if (e.type === "assistant") { done(grouper.push("hatchling", e.delta, Date.now())); drafts(); }
        else if (e.type === "listening") { if (e.on) turnStarts(); set({ listening: e.on }); }
        else if (e.type === "speaking") set({ speaking: e.on });
        else if (e.type === "error" && e.fatal) fail(e.message);
      },
    });
    if (mine !== gen) return void opened.close().catch(() => undefined);
    session = opened;
    describeSpeaker();
    opened.setMuted(voice.muted);
    taken();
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
    if (mine !== gen) return;
    session = null;
    set({ status: "off" });
    fail(micOr(e as Error));
  }
}

/** `gently` lets the hosted voice finish what it is saying instead of cutting it. */
export function stopVoice(gently = false): void {
  cue?.cancel(); cue = null;
  gen++;
  handoff.clear();
  localController?.abort();
  localController = null;
  endLocalReply();
  settle();
  heard = 0;
  const s = session;
  session = null;
  pusher?.stop(); pusher = null;
  stopFocus?.(); stopFocus = null;
  if (ticker) clearInterval(ticker);
  const e = ears;
  ears = null;
  set({ status: "off", draft: { user: "", hatchling: "" }, speaking: false, listening: false, held: null, saying: false, fetched: null, warning: null, audioWarning: null });
  if (s) void (gently ? sayOut(s) : s.close()).catch(() => undefined);
  void e?.close().catch(() => undefined);
  voiceOf?.stop(); voiceOf = null;
  mouth?.close(); mouth = null;
}

/** The setting changed: what hears the user is swapped, if anything was listening. */
export function voiceChanged(): void {
  const on = !!session || !!ears || voice.status === "connecting" || !!voice.failed;
  stopVoice();
  set({ failed: null });
  if (on && getState().voice) void startVoice();
}

export function setMuted(muted: boolean): void { if (muted) cue?.cancel(); session?.setMuted(muted); ears?.setMuted(muted); set({ muted }); }

/** You can always type instead of speaking. Typed and spoken turns behave the same. */
export function sendTurn(text: string): void {
  cue?.cancel();
  if (session && voiceLive()) { void post("/api/bubbles", { who: "user", text }).catch(() => undefined); turnStarts(); hosted.heard(text); session.sendText(text); }
  else void ask(text);
}

/** Results from the thinker: one sentence for the voice to say. The hatchling says done only once it is confirmed. */
export function thinkerSaid(text: string): void { if (session && voiceLive()) session.say(text); }

/** Says what a hatchling held until it was given the floor, with whichever voice is on. */
export function sayHeld(texts: string[]): void {
  if (mouth) for (const t of texts) mouth.say(t);
  else if (session && voiceLive()) for (const t of texts) session.say(t);
}

/**
 * The floor goes to a hatchling: the line talks to it, it is the one heard, and it says and shows what it held
 * (floor-watch.ts). The hosted voice is one voice: it is told whose words it now carries.
 */
export function giveFloor(hatchling: string): void {
  const d = getState().definition;
  if (!d.hatchlings[hatchling]) return;
  const to = hatchling === "h_first" ? null : hatchling;
  if (to) setState((s) => (s.talkBubbles[`w.${to}`] ? {} : { talkBubbles: { ...s.talkBubbles, [`w.${to}`]: [] } }));
  setState((s) => ({ nav: { ...s.nav, to, talk: null } }));
}

/** An answer to a choice card: to the daemon if a run asked, else to the voice as the user's turn. */
export function answer(askId: string, option: string | string[]): void {
  if (askId.startsWith("local_")) {
    setState((s) => ({ cards: s.cards.filter((c) => c.content.askId !== askId) }));
    sendTurn(Array.isArray(option) ? option.join(", ") : option);
  } else void post<{ ok: boolean }>("/api/answer", { askId, option }).then((r) => {
    // Nobody asks it any more: it goes, rather than stay as a card that takes no answer.
    if (r.ok) return;
    setState((s) => ({ cards: s.cards.filter((c) => c.content.askId !== askId) }));
    toast("No longer asked");
  }).catch(() => toast("Not sent"));
}
