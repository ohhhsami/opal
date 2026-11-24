// The stage, in three parts that sit in different places. The canvas is a main surface, as big as a page.
// The line you talk into is always at the foot of the window. The conversation itself stays out of the way:
// what was just said shows for a moment above the line, and the whole thread opens only when asked for.
import { Icon, ProposalRow, StageGlyph, useEgg } from "@egg/blocks";
import { useEffect, useRef, useState } from "react";
import { post } from "../api.ts";
import { go, useStore } from "../state.ts";
import { Canvas } from "./Canvas.tsx";
import { fitAll } from "./canvas-store.ts";
import { levels, sendTurn, setMuted, startVoice, stopVoice, thinkerSaid, useVoice } from "./voice.ts";

/** How long something just said stays above the line while the thread is shut. */
const CAPTION_MS = 9000;

function Presence() {
  const v = useVoice();
  const running = useStore((s) => s.running.h_first);
  const stage = useStore((s) => s.growth.h_first?.stage ?? "hatched");
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (v.status === "off") return;
    let raf = 0;
    const tick = () => { const l = levels(); ref.current?.style.setProperty("--level", String(Math.max(l.mic, l.out))); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [v.status]);
  const busy = running === "running" || running === "checking";
  return <span className="presence" ref={ref} data-speaking={v.speaking || undefined} data-listening={v.listening || undefined} data-busy={busy || undefined}><StageGlyph stage={stage} size={22} /></span>;
}

/** What is being said right now, before it settles into a bubble. */
function useDrafts() {
  const live = useStore((s) => s.live.h_first ?? "");
  const v = useVoice();
  // A live reply is shown as it is typed, up to its first sentences; the rest goes on cards.
  const hatchling = v.draft.hatchling || live.replace(/```[\s\S]*$/, "").split(/(?<=[.!?])\s/).slice(0, 2).join(" ").slice(0, 160);
  return { user: v.draft.user, hatchling };
}

function Activity() {
  const activity = useStore((s) => s.activity);
  const rt = useEgg();
  const line = Object.entries(activity).find(([, l]) => l);
  if (!line) return null;
  return <div className="egg-activity-line"><span className="egg-pulse" /><span className="egg-ink-3">{rt.definition.hatchlings[line[0]]?.name ?? ""} {line[1]}</span></div>;
}

/** The whole conversation, opened from the line. */
function Thread() {
  const bubbles = useStore((s) => s.bubbles);
  const proposals = useStore((s) => s.proposals);
  const drafts = useDrafts();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [bubbles.length, drafts.user, drafts.hatchling]);
  const recent = bubbles.slice(-40);
  return (
    <div className="thread egg-surface" data-egg-panel>
      <header className="thread-head">
        <Presence />
        <button type="button" className="egg-icon-button" aria-label="Close" onClick={() => go({ chat: false })}><Icon name="chevron-down" size={16} /></button>
      </header>
      {proposals.length > 0 && <div className="egg-proposals">{proposals.slice(0, 3).map((p) => <ProposalRow key={p.id} p={p} />)}</div>}
      <div className="bubbles">
        {recent.map((b) => <div key={b.id} className="bubble" data-who={b.who}>{b.text}</div>)}
        {drafts.user && <div className="bubble" data-who="user" data-draft>{drafts.user}</div>}
        {drafts.hatchling && <div className="bubble" data-who="hatchling" data-draft>{drafts.hatchling}</div>}
        <Activity />
        <div ref={end} />
      </div>
    </div>
  );
}

/** With the thread shut, the last thing said still shows for a moment, so you are never talking into nothing. */
function Captions() {
  const bubbles = useStore((s) => s.bubbles);
  const drafts = useDrafts();
  const [, tick] = useState(0);
  const now = Date.now();
  const fresh = bubbles.slice(-2).filter((b) => now - Date.parse(b.at) < CAPTION_MS);
  useEffect(() => {
    if (!fresh.length) return;
    const t = setTimeout(() => tick((n) => n + 1), CAPTION_MS - (Date.now() - Date.parse(fresh[0]!.at)) + 30);
    return () => clearTimeout(t);
  }, [fresh.map((b) => b.id).join()]);
  const open = () => go({ chat: true });
  return (
    <div className="captions">
      {fresh.map((b) => <button type="button" key={b.id} className="caption" data-who={b.who} onClick={open}>{b.text}</button>)}
      {drafts.user && <button type="button" className="caption" data-who="user" data-draft onClick={open}>{drafts.user}</button>}
      {drafts.hatchling && <button type="button" className="caption" data-who="hatchling" data-draft onClick={open}>{drafts.hatchling}</button>}
      <Activity />
    </div>
  );
}

function TalkLine() {
  const [text, setText] = useState("");
  const v = useVoice();
  const canSpeak = useStore((s) => s.voice);
  const chat = useStore((s) => s.nav.chat);
  const waiting = useStore((s) => s.proposals.length);
  const running = useStore((s) => s.running.h_first);
  const busy = running === "running" || running === "checking" || running === "waiting";
  const send = () => { if (text.trim()) { sendTurn(text.trim()); setText(""); } };
  return (
    <div className="talk">
      <input className="egg-input" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") send(); }} data-talk aria-label="Talk to your hatchling" />
      {busy && <button type="button" className="egg-icon-button" aria-label="Stop" onClick={() => void post("/api/stop", { hatchling: "h_first" })}><Icon name="square" size={13} /></button>}
      {canSpeak && (v.status === "off"
        ? <button type="button" className="egg-icon-button" aria-label="Talk" onClick={() => void startVoice()}><Icon name="mic" size={16} /></button>
        : <><button type="button" className="egg-icon-button talk-live" aria-label={v.muted ? "Unmute" : "Mute"} aria-pressed={!v.muted} data-status={v.status} onClick={() => setMuted(!v.muted)}><Icon name={v.muted ? "mic-off" : "mic"} size={16} /></button>
            <button type="button" className="egg-icon-button" aria-label="End voice" onClick={stopVoice}><Icon name="x" size={14} /></button></>)}
      <button type="button" className="egg-icon-button talk-chat" aria-label="Conversation" aria-pressed={chat} data-dot={(!chat && waiting > 0) || undefined} onClick={() => go({ chat: !chat })}><Icon name="message-circle" size={16} /></button>
    </div>
  );
}

/** The foot of the window: the line, and above it either the thread or what was just said. */
export function TalkDock() {
  const chat = useStore((s) => s.nav.chat);
  const bubbles = useStore((s) => s.bubbles);
  const said = useRef<string | null>(null);
  // What the thinker reported is said by the voice, once.
  useEffect(() => {
    const last = bubbles.at(-1);
    if (last && last.who === "hatchling" && last.run && said.current !== last.id) { said.current = last.id; thinkerSaid(last.text); }
  }, [bubbles]);
  return <>{chat ? <Thread /> : <Captions />}<TalkLine /></>;
}

/** The canvas as a main surface: cards on a sheet the size of a page. */
export function CanvasPanel() {
  const cards = useStore((s) => s.cards.length);
  return (
    <div className="panel stage egg-surface" data-egg-panel>
      <header className="panel-head">
        <span className="panel-title">Canvas</span>
        <span className="panel-head-end">
          {cards > 1 && <button type="button" className="egg-icon-button" aria-label="Fit all" onClick={fitAll}><Icon name="maximize-2" size={14} /></button>}
          {cards > 0 && <button type="button" className="egg-icon-button" aria-label="Clear" onClick={() => void post("/api/cards/clear")}><Icon name="trash-2" size={14} /></button>}
          <button type="button" className="egg-icon-button" aria-label="Close" data-keys="esc" onClick={() => go({ stage: "closed" })}><Icon name="x" size={15} /></button>
        </span>
      </header>
      <Canvas />
    </div>
  );
}
