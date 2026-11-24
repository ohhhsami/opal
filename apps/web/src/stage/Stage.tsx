// The stage: the hatchling's presence, its bubbles, and a canvas. Speech first, one short bubble at a time.
import { Icon, ProposalRow, StageGlyph, useEgg } from "@egg/blocks";
import { useEffect, useRef, useState } from "react";
import { post } from "../api.ts";
import { go, useStore } from "../state.ts";
import { Canvas } from "./Canvas.tsx";
import { levels, sendTurn, setMuted, startVoice, stopVoice, thinkerSaid, useVoice } from "./voice.ts";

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

function Bubbles() {
  const bubbles = useStore((s) => s.bubbles);
  const live = useStore((s) => s.live.h_first ?? "");
  const activity = useStore((s) => s.activity);
  const v = useVoice();
  const rt = useEgg();
  const end = useRef<HTMLDivElement>(null);
  const said = useRef<string | null>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [bubbles.length, live, v.draft.user, v.draft.hatchling]);
  // What the thinker reported is said by the voice, once.
  useEffect(() => {
    const last = bubbles.at(-1);
    if (last && last.who === "hatchling" && last.run && said.current !== last.id) { said.current = last.id; thinkerSaid(last.text); }
  }, [bubbles]);
  const line = Object.entries(activity).find(([, l]) => l);
  const recent = bubbles.slice(-14);
  // A live reply is shown as it is typed, up to its first sentence; the rest goes on cards.
  const draft = v.draft.hatchling || live.replace(/```[\s\S]*$/, "").split(/(?<=[.!?])\s/).slice(0, 2).join(" ").slice(0, 160);
  return (
    <div className="bubbles">
      {recent.map((b, i) => <div key={b.id} className="bubble" data-who={b.who} data-old={i < recent.length - 3 || undefined}>{b.text}</div>)}
      {v.draft.user && <div className="bubble" data-who="user" data-draft>{v.draft.user}</div>}
      {draft && <div className="bubble" data-who="hatchling" data-draft>{draft}</div>}
      {line && <div className="egg-activity-line"><span className="egg-pulse" /><span className="egg-ink-3">{rt.definition.hatchlings[line[0]]?.name ?? ""} {line[1]}</span></div>}
      <div ref={end} />
    </div>
  );
}

export function TalkLine({ autoFocus }: { autoFocus?: boolean }) {
  const [text, setText] = useState("");
  const v = useVoice();
  const canSpeak = useStore((s) => s.voice);
  const running = useStore((s) => s.running.h_first);
  const busy = running === "running" || running === "checking" || running === "waiting";
  const send = () => { if (text.trim()) { sendTurn(text.trim()); setText(""); } };
  return (
    <div className="talk">
      <input className="egg-input" autoFocus={autoFocus} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") send(); }} data-talk />
      {busy && <button type="button" className="egg-icon-button" aria-label="Stop" onClick={() => void post("/api/stop", { hatchling: "h_first" })}><Icon name="square" size={13} /></button>}
      {canSpeak && (v.status === "off"
        ? <button type="button" className="egg-icon-button" aria-label="Talk" onClick={() => void startVoice()}><Icon name="mic" size={16} /></button>
        : <><button type="button" className="egg-icon-button talk-live" aria-label="Mute" aria-pressed={!v.muted} data-status={v.status} onClick={() => setMuted(!v.muted)}><Icon name={v.muted ? "mic-off" : "mic"} size={16} /></button>
            <button type="button" className="egg-icon-button" aria-label="End" onClick={stopVoice}><Icon name="x" size={14} /></button></>)}
    </div>
  );
}

export function Stage({ full }: { full: boolean }) {
  const proposals = useStore((s) => s.proposals);
  const cards = useStore((s) => s.cards.length);
  return (
    <div className="stage egg-surface" data-full={full || undefined} data-egg-panel>
      <header className="stage-head">
        <Presence />
        <span className="stage-head-end">
          {cards > 0 && <button type="button" className="egg-icon-button" aria-label="Clear" onClick={() => void post("/api/cards/clear")}><Icon name="trash-2" size={14} /></button>}
          <button type="button" className="egg-icon-button" aria-label={full ? "Beside" : "Full"} onClick={() => go({ stage: full ? "side" : "full" })}><Icon name={full ? "minimize-2" : "maximize-2"} size={14} /></button>
          <button type="button" className="egg-icon-button" aria-label="Close" onClick={() => go({ stage: "closed" })}><Icon name="x" size={15} /></button>
        </span>
      </header>
      <div className="stage-body">
        <Canvas />
        <div className="stage-thread">
          {proposals.length > 0 && <div className="egg-proposals">{proposals.slice(0, 3).map((p) => <ProposalRow key={p.id} p={p} />)}</div>}
          <Bubbles />
          <TalkLine autoFocus />
        </div>
      </div>
    </div>
  );
}
