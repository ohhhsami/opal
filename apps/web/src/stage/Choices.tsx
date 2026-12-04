// The options of a choice card, wherever it is answered: one click for one option, a tick each when several fit,
// and always a line for the owner's own words (plan/07-stage-voice-canvas.md).
import { Icon } from "@egg/blocks";
import { useState } from "react";
import "./choices.css";

/** The offer's way out: never one of several picked, always an answer on its own. */
const PASS = "Not now";

export function Choices({ options, several, onAnswer }: { options: string[]; several?: boolean; onAnswer: (picks: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [own, setOwn] = useState("");
  const picks = [...options.filter((o) => picked.includes(o)), ...(own.trim() ? [own.trim()] : [])];
  const send = (): void => { if (picks.length) onAnswer(picks); };
  const toggle = (o: string): void => setPicked((p) => (p.includes(o) ? p.filter((x) => x !== o) : [...p, o]));
  return (
    <div className="choices" data-several={several || undefined}>
      <div className="choices-options">
        {options.map((o) => several && o !== PASS
          ? <button type="button" key={o} className="egg-button" aria-pressed={picked.includes(o)} onClick={() => toggle(o)}><span className="choices-tick" aria-hidden>{picked.includes(o) && <Icon name="check" size={11} />}</span>{o}</button>
          : <button type="button" key={o} className="egg-button" onClick={() => onAnswer([o])}>{o}</button>)}
      </div>
      <span className="choices-own">
        <input className="egg-input" aria-label="Other" placeholder="Type your own…" value={own} onChange={(e) => setOwn(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        {(several || own.trim()) && <button type="button" className="egg-icon-button" data-tone="accent" aria-label="Send" disabled={!picks.length} onClick={send}><Icon name="corner-down-left" size={13} /></button>}
      </span>
    </div>
  );
}
