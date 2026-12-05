// The same choice and Send controls on the canvas, in work and on waiting cards (E9, E16).
import { Icon } from "@egg/blocks";
import { useLayoutEffect, useRef, useState } from "react";
import "./choices.css";

/** The offer's way out: never one of several picked, always an answer on its own. */
const PASS = "Not now";

export function Choices({ options, several, onAnswer }: { options: string[]; several?: boolean; onAnswer: (picks: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [own, setOwn] = useState("");
  const sendButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!several && picked.length) sendButton.current?.focus({ preventScroll: true });
  }, [picked, several]);

  const picks = [...options.filter((o) => picked.includes(o)), ...(own.trim() ? [own.trim()] : [])];
  const send = (): void => { if (picks.length) onAnswer(picks); };
  const select = (option: string): void => {
    if (several) setPicked((p) => p.includes(option) ? p.filter((o) => o !== option) : [...p, option]);
    else { setOwn(""); setPicked([option]); }
  };
  return (
    <div className="choices" data-several={several || undefined}>
      <div className="choices-options">
        {options.map((o) => o !== PASS
          ? <button type="button" key={o} className="egg-button" aria-pressed={picked.includes(o)} onClick={() => select(o)}>{several && <span className="choices-tick" aria-hidden>{picked.includes(o) && <Icon name="check" size={11} />}</span>}{o}</button>
          : <button type="button" key={o} className="egg-button" onClick={() => onAnswer([o])}>{o}</button>)}
      </div>
      <div className="choices-reply">
        <span className="choices-own">
          <input className="egg-input" aria-label="Other" placeholder="Type your own…" value={own} onChange={(e) => { setOwn(e.target.value); if (!several && picked.length) setPicked([]); }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        </span>
        <button ref={sendButton} type="button" className="egg-button answer-send" data-tone="accent" disabled={!picks.length} onClick={send}>Send</button>
      </div>
    </div>
  );
}
