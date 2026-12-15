// The stage, in three parts that sit in different places. The canvas is a main surface, as big as a page.
// The line you talk into is always at the foot of the window. The conversation itself stays out of the way:
// what was just said shows for a moment above the line, and the whole thread opens when the line is selected.
import { Icon, ProposalRow, StageGlyph, useEgg } from "@egg/blocks";
import { useEffect, useRef, useState } from "react";
import { del, post, upload } from "../api.ts";
import { loadStage } from "../sync.ts";
import { ask } from "../runtime.tsx";
import { isDialogue, type Bubble, type BubbleAttachment } from "@egg/schema";
import { getState, go, toast, useStore } from "../state.ts";
import { Handoff } from "./Handoff.tsx";
import { Canvas } from "./Canvas.tsx";
import { HatchlingSwitch } from "./HatchlingSwitch.tsx";
import { Conversations } from "./Conversations.tsx";
import { TalkThread } from "./Talk.tsx";
import { ChatsButton } from "./ChatsButton.tsx";
import { watch } from "./Work.tsx";
import { turnScreen } from "./screen.ts";
import { useReceiptCaption } from "./receipt-caption.ts";
import { chatTranscript, isChatUpdate, repeatsLookup } from "./chat-transcript.ts";
import { BubbleContent, ChatUpdates } from "./BubbleContent.tsx";
import { fitAll } from "./canvas-store.ts";
import { named, nameOf } from "./floor.ts";
import "./floor-watch.ts";
// What the thinker reported is said by the hosted voice, one sentence a reply.
import "./live-narration.ts";
import { autoVoice, endVoice, giveFloor, levels, sendTurn, setMuted, startVoice, stopVoice, useVoice } from "./voice.ts";

/** How long something just said stays above the line while the thread is shut. It fades over the last part. */
const CAPTION_MS = 5000;
const FADE_MS = 700;
/** A reply still being said aloud stays up until the voice ends, and this long after. */
const AFTER_VOICE_MS = 1500;

function Presence() {
  const v = useVoice();
  const running = useStore((s) => s.running.h_first);
  const stage = useStore((s) => s.growth.h_first?.stage ?? "hatched");
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (v.status === "off" || v.status === "ready") return;
    let raf = 0;
    const tick = () => { const l = levels(); ref.current?.style.setProperty("--level", String(Math.max(l.mic, l.out))); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [v.status]);
  const busy = running === "running" || running === "checking";
  return <span className="presence" ref={ref} data-speaking={v.speaking || undefined} data-listening={v.listening || undefined} data-busy={busy || undefined}><StageGlyph stage={stage} size={22} /></span>;
}

const NONE: Bubble[] = [];
/** The hatchling with the floor, and what it has said to you: the thread for the first, its own conversation for a helper. */
const useFloor = () => useStore((s) => (!s.nav.talk && s.nav.to && s.definition.hatchlings[s.nav.to] ? s.nav.to : "h_first"));
const useSaid = (who: string) => useStore((s) => (who === "h_first" ? s.bubbles : s.talkBubbles[`w.${who}`] ?? NONE));

/** What is being said right now, before it settles into a bubble. */
function useDrafts(previous: Bubble | undefined) {
  const who = useFloor();
  const live = useStore((s) => s.live[who] ?? "");
  const v = useVoice();
  // A live reply is shown as it is typed, up to its first sentences; the whole of it lands in the thread as bubbles.
  // A reply the user is talking over stays as it was when they came in, though it is still being written.
  const hatchling = v.draft.hatchling || (v.held ?? live).replace(/```[\s\S]*$/, "").split(/(?<=[.!?])\s/).slice(0, 2).join(" ").slice(0, 160);
  const repeated = v.draft.hatchling && !v.draft.user && repeatsLookup(previous, v.draft.hatchling);
  return { user: v.draft.user, hatchling: repeated ? "" : hatchling, held: v.held !== null };
}

function Activity() {
  const activity = useStore((s) => s.activity);
  const rt = useEgg();
  const line = Object.entries(activity).find(([, l]) => l);
  if (!line) return null;
  return <div className="egg-activity-line"><span className="egg-pulse" /><span className="egg-ink-3">{rt.definition.hatchlings[line[0]]?.name ?? ""} {line[1]}</span></div>;
}

/** The whole conversation, opened from the line. On the chats page (`page`) it shows all of it, with no list or close. */
export function Thread({ page = false }: { page?: boolean }) {
  const stored = useStore(s => s.bubbles);
  const thread = useStore(s => s.thread);
  const bubbles = chatTranscript(stored.filter(b => !isChatUpdate(b)), "h_first");
  const proposals = useStore((s) => s.proposals);
  const title = useStore((s) => s.threads.find((t) => t.id === s.thread)?.title ?? "");
  const count = useStore((s) => s.threads.length);
  const drafts = useDrafts(bubbles.at(-1));
  const receipt = useReceiptCaption(stored, thread);
  const [listing, setListing] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [bubbles.length, drafts.user, drafts.hatchling, receipt, listing]);
  // The list shows how each conversation stands now, not how it stood when the page loaded.
  useEffect(() => { if (listing) void loadStage().catch(() => undefined); }, [listing]);
  const fresh = () => { void post("/api/threads").catch(() => undefined); setListing(false); };
  const recent = page ? bubbles : bubbles.slice(-40);
  return (
    <div className="thread egg-surface" data-egg-panel>
      <header className="thread-head">
        <Presence />
        {page
          ? <span className="thread-title"><span>{title || "New conversation"}</span></span>
          : <button type="button" className="thread-title" aria-expanded={listing} aria-label="Conversations" data-tip={`${count} conversation${count === 1 ? "" : "s"}`} onClick={() => setListing(!listing)}><span>{title || "New conversation"}</span><Icon name="chevron-down" size={14} /></button>}
        <button type="button" className="egg-icon-button" aria-label="New conversation" onClick={fresh}><Icon name="plus" size={16} /></button>
        <ChatsButton page={page} />
      </header>
      {listing ? <Conversations onDone={() => setListing(false)} /> : <>
        {proposals.length > 0 && <div className="egg-proposals">{proposals.slice(0, 3).map((p) => <ProposalRow key={p.id} p={p} />)}</div>}
        <ChatUpdates key={thread} bubbles={stored} />
        <div className="bubbles">
          <Handoff />
          {recent.map((b) => b.mark === "compacted"
            ? <div key={b.id} className="thread-mark"><span>Earlier part summarised</span></div>
            : <div key={b.id} className="bubble" data-who={b.who}>{b.topic && <span className="bubble-topic">{b.topic}</span>}<BubbleContent bubble={b} /></div>)}
          {drafts.user && <div className="bubble" data-who="user" data-draft>{drafts.user}</div>}
          {receipt && <div className="bubble" data-who="hatchling" data-draft>{receipt}</div>}
          {drafts.hatchling && <div className="bubble" data-who="hatchling" data-draft data-held={drafts.held || undefined}>{drafts.hatchling}</div>}
          <Activity />
          <div ref={end} />
        </div>
      </>}
    </div>
  );
}

/** One thing just said. It fades out over the end of its time: `end`, or never while it is being said. */
function Caption({ who, end, onClick, children }: { who: string; end: number; onClick: () => void; children: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (end === Infinity) return;
    const wait = Math.max(0, end - FADE_MS - Date.now());
    const a = ref.current?.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(-6px)", filter: "blur(3px)" }], { duration: FADE_MS, delay: wait, easing: "ease-in", fill: "forwards" });
    return () => a?.cancel();
  }, [end]);
  return <button ref={ref} type="button" className="caption" data-who={who} onClick={onClick}>{children}</button>;
}

/** With the thread shut, the last thing said still shows for a moment, so you are never talking into nothing. */
function Captions() {
  const who = useFloor();
  const stored = useSaid(who);
  const thread = useStore(s => s.thread);
  const receipt = useReceiptCaption(stored, who === "h_first" ? thread : "w." + who);
  const bubbles = chatTranscript(stored, who);
  const drafts = useDrafts(bubbles.at(-1));
  const v = useVoice();
  const [, tick] = useState(0);
  const now = Date.now();
  // What the hatchling said that was up while the voice was saying it stays up until the voice is done.
  const kept = useRef(new Set<string>());
  const voiceEnd = v.saying ? Infinity : v.saidAt + AFTER_VOICE_MS;
  if (voiceEnd <= now) kept.current.clear();
  const endOf = (b: Bubble) => Math.max(Date.parse(b.at) + CAPTION_MS, kept.current.has(b.id) ? voiceEnd : 0);
  // Only the last thing said; while a helper is saying something, only that.
  const fresh = drafts.hatchling ? [] : bubbles.filter((b) => (isDialogue(b) || b.requestedReply) && !b.mark).slice(-1).filter((b) => endOf(b) > now);
  if (v.saying) for (const b of fresh) if (b.who !== "user") kept.current.add(b.id);
  const next = Math.min(...fresh.map(endOf));
  useEffect(() => {
    if (!fresh.length || next === Infinity) return;
    const t = setTimeout(() => tick((n) => n + 1), next - Date.now() + 30);
    return () => clearTimeout(t);
  }, [fresh.map((b) => b.id).join(), next]);
  const open = () => go({ chat: true });
  return (
    <div className="captions">
      {fresh.map((b) => <Caption key={b.id} who={b.who} end={endOf(b)} onClick={open}>{b.text}</Caption>)}
      {drafts.user && <button type="button" className="caption" data-who="user" data-draft onClick={open}>{drafts.user}</button>}
      {receipt && !drafts.hatchling && <button type="button" className="caption" data-who="hatchling" data-draft onClick={open}>{receipt}</button>}
      {drafts.hatchling && <button type="button" className="caption" data-who="hatchling" data-draft data-held={drafts.held || undefined} onClick={open}>{drafts.hatchling}</button>}
      <Activity />
    </div>
  );
}

/** Typed at the start of the line, `/goal` makes the turn a goal. */
const GOAL = /^\/goal\b\s*/i;

function TalkLine({ wide = false }: { wide?: boolean }) {
  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<BubbleAttachment[]>([]);
  const [focused, setFocused] = useState(false);
  const v = useVoice();
  const canSpeak = useStore((s) => s.voice);
  const chat = useStore((s) => s.nav.chat);
  const waiting = useStore((s) => s.proposals.length);
  // The line talks to Opal unless a helper was picked. Its own conversation is open until shut.
  const to = useStore((s) => (s.nav.to && s.definition.hatchlings[s.nav.to] ? s.nav.to : null));
  const toName = useStore((s) => (to ? nameOf(s.definition, to) : ""));
  const who = to ?? "h_first";
  const running = useStore((s) => s.running[who]);
  const busy = running === "running" || running === "checking" || running === "waiting";
  const line = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  useEffect(() => { if (canSpeak) autoVoice(); }, [canSpeak]);
  useEffect(() => {
    const on = (e: Event) => { const words = (e as CustomEvent<string>).detail; if (words) setText(words); line.current?.focus(); };
    addEventListener("egg:talk", on);
    return () => removeEventListener("egg:talk", on);
  }, []);
  // When the voice is on, the line says whether it can hear you yet.
  // When it went off by itself, the line says why in its first few words, until the next start.
  const failed = v.status === "off" ? v.failed : null;
  const hint = v.status === "connecting" || v.status === "reconnecting" ? "Connecting" : v.status === "standby" ? "Paused" : v.status === "ready" || (v.status === "live" && v.muted) ? "Muted" : v.listening ? "Hearing you" : failed ? failed.split(". ")[0]!.replace(/\.$/, "") : undefined;
  const talk = useStore((s) => (s.nav.chat ? s.nav.talk : null));
  const talkName = useStore((s) => { const t = talk ? s.talks.find((x) => x.id === talk) : null; return t ? [...t.members].sort((a, b) => (a === "h_first" ? -1 : b === "h_first" ? 1 : 0)).map((m) => nameOf(s.definition, m)).join(" · ") : ""; });
  const send = () => {
    let words = text.trim();
    if (!words && !attachments.length) return;
    // `/goal` makes the turn a goal: kept at, another way each try, until it is reached (plan/26-several-at-once.md).
    const goal = !talk && GOAL.test(words);
    if (goal) { words = words.replace(GOAL, "").trim(); if (!words) return; }
    // Give each send path the open task before switching back to the conversation.
    queueMicrotask(() => watch(null));
    if (goal && !talk) {
      ask(words, undefined, to ?? undefined, undefined, attachments.length ? attachments : undefined, true);
      setAttachments([]);
      setText("");
      return;
    }
    if (talk && (attachments.length || goal)) {
      void post(`/api/talks/${talk}/say`, { text: words, screen: turnScreen(), attachments, goal })
        .then(() => { setAttachments(all => all.filter(f => !attachments.some(sent => sent.id === f.id))); setText(current => current === text ? "" : current); }).catch((error: Error) => toast(error.message));
      return;
    }
    if (attachments.length) {
      ask(words, undefined, to ?? undefined, undefined, attachments);
      setAttachments([]);
      setText("");
      return;
    }
    // A hatchling called by name is given the floor, and hears what came after its name.
    const call = talk ? null : named(words, getState().definition);
    if (call) { giveFloor(call.hatchling); if (call.rest) { if (call.hatchling === "h_first") sendTurn(call.rest); else ask(call.rest, undefined, call.hatchling); } }
    else if (talk) void post(`/api/talks/${talk}/say`, { text: words, screen: turnScreen() }).catch(() => undefined);
    else if (to) ask(words, undefined, to);
    else sendTurn(words);
    setText("");
  };
  // While the voice is on the line stays open to type into, and says whether it can hear you.
  const voiceOn = v.status !== "off";
  // Talking, not typing: the line draws in to its status and the voice's buttons, and opens again when pressed.
  const small = !wide && voiceOn && !chat && !focused && !text && !attachments.length;
  const goal = !talk && GOAL.test(text);
  return (
    <>
    {(v.warning || v.audioWarning) && <div className="talk-warning">
      <span role="status">{v.warning ?? v.audioWarning}</span>
      <button type="button" className="egg-bare" onClick={() => { stopVoice(); void startVoice(); }}>Retry</button>
    </div>}
    {chat && attachments.length > 0 && <div className="attachment-tray">{attachments.map((file) => <span className="attachment-chip" key={file.id}>{file.name}<button type="button" aria-label={`Remove ${file.name}`} onClick={() => setAttachments((all) => all.filter((f) => f.id !== file.id))}>×</button></span>)}</div>}
    <div className="talk" data-voice={voiceOn || undefined} data-small={small || undefined} data-status={v.status} data-muted={v.muted || undefined} data-failed={failed ? "" : undefined} data-dot={(!chat && waiting > 0) || undefined}
      onClick={(e) => { if (small && !(e.target as Element).closest("button")) line.current?.focus(); }}>
      <HatchlingSwitch />
      <input ref={files} type="file" multiple hidden onChange={async (e) => {
        const picked = [...(e.currentTarget.files ?? [])].slice(0, Math.max(0, 8 - attachments.length));
        e.currentTarget.value = "";
        if (picked.length === 0) { toast("Attach up to 8 files"); return; }
        for (const file of picked) {
          try { const saved = await upload(file); setAttachments((all) => [...all, saved]); }
          catch (err) { toast(err instanceof Error ? err.message : "Upload failed"); }
        }
      }} />
      {!talk && <button type="button" className="egg-icon-button talk-attach" aria-label="Attach files or images" onClick={() => { go({ chat: true }); files.current?.click(); }}><Icon name="paperclip" size={16} /></button>}
      {goal && <span className="talk-goal" aria-label="Goal" data-tip="Goal: kept at until it is reached"><Icon name="target" size={16} /></span>}
      <label className="talk-entry">
        <input ref={line} className="egg-input" value={text} onChange={(e) => setText(e.target.value)} onFocus={() => { setFocused(true); if (!chat) go({ chat: true }); }} onBlur={() => setFocused(false)}
          onKeyDown={(e) => { if (e.key === "Enter") send(); else if (e.key === "Tab" && !talk && text.length > 1 && "/goal ".startsWith(text.toLowerCase())) { e.preventDefault(); setText("/goal "); } }}
          placeholder={hint ?? (talk ? talkName : to ? toName : undefined)} data-talk aria-label={to ? `Talk to ${toName}` : "Talk to Opal"} />
        {small && !hint && !to && <Icon name="message-circle" size={15} />}
      </label>
      {busy && (chat || focused) && <button type="button" className="egg-icon-button" aria-label={`Stop ${toName || "Opal"}’s work`} onClick={() => void post("/api/stop", { hatchling: who })}><Icon name="square" size={13} /></button>}
      {canSpeak && (v.status === "off"
        ? <button type="button" className="egg-icon-button talk-mic" aria-label="Talk" data-mic data-tip={failed ? "Try again" : undefined} data-failed={failed ? "" : undefined} onClick={() => { setMuted(false); void startVoice(); }}><Icon name={failed ? "mic-off" : "mic"} size={16} /></button>
        : <><button type="button" className="egg-icon-button talk-live" data-mic aria-label={v.muted ? "Unmute microphone" : "Mute microphone"} aria-keyshortcuts="Space" data-keys="Space" data-status={v.status} onClick={() => setMuted(!v.muted)}><Icon name={v.muted ? "mic-off" : "mic"} size={16} /></button>
            <button type="button" className="egg-bare talk-end" onClick={endVoice}>End voice</button></>)}
    </div>
    </>
  );
}

/** The foot of the window: the line, and above it either the thread or what was just said. */
export function TalkDock() {
  const chat = useStore((s) => s.nav.chat);
  const helper = useStore((s) => (s.nav.to && s.definition.hatchlings[s.nav.to] ? s.nav.to : null));
  const talk = useStore((s) => s.nav.talk);
  // On the chats page the conversation is the page's middle; the line stays here, full width, below it.
  const page = useStore((s) => s.nav.overlay === "chats");
  // A press anywhere else shuts the thread and lets go of the line, even where the room keeps the press to itself.
  useEffect(() => {
    if (!chat || page) return;
    const away = (e: PointerEvent) => {
      // A file opened from the conversation is read over it: the conversation is still there when the sheet shuts.
      if ((e.target as Element | null)?.closest?.(".chrome-talk, .sheet-back, .first-arrival-shield")) return;
      const at = document.activeElement;
      if (at instanceof HTMLElement && at.closest(".chrome-talk")) at.blur();
      go({ chat: false });
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [chat, page]);
  if (page) return <TalkLine wide />;
  return <>{chat ? (talk ? <TalkThread id={talk} /> : helper ? <TalkThread key={helper} id={`w.${helper}`} members={[helper]} /> : <Thread />) : <Captions />}<TalkLine /></>;
}

/** The canvas as a main surface: cards on a sheet the size of a page. */
export function CanvasPanel() {
  const cards = useStore((s) => s.cards.length);
  const title = useStore((s) => s.threads.find((t) => t.id === s.thread)?.title ?? "");
  return (
    <div className="panel stage egg-surface" data-egg-panel>
      <header className="panel-head">
        <span className="panel-title">Canvas</span>
        {title && <button type="button" className="egg-bare stage-thread" onClick={() => go({ chat: true })}>{title}</button>}
        <span className="panel-head-end">
          <Handoff compact />
          {cards > 1 && <button type="button" className="egg-icon-button" aria-label="Fit all" onClick={fitAll}><Icon name="maximize-2" size={14} /></button>}
          {cards > 0 && <button type="button" className="egg-icon-button" aria-label="Clear" onClick={() => void post("/api/cards/clear")}><Icon name="trash-2" size={14} /></button>}
          <button type="button" className="egg-icon-button" aria-label="Close" data-keys="esc" onClick={() => go({ stage: "closed" })}><Icon name="x" size={15} /></button>
        </span>
      </header>
      <Canvas />
    </div>
  );
}
