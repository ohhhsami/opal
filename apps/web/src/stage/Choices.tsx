// The same choice and Send controls on the canvas, in work and on waiting cards (E9, E16).
import { Icon } from "@egg/blocks";
import { type CSSProperties, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import "./choices.css";

/** The offer's way out: never one of several picked, always an answer on its own. */
const PASS = "Not now";
/** Held this long, an option fills from the left; once full, what is picked goes with it, without Send (owner, 2026-12-07). */
export const HOLD_MS = 700;

/**
 * A button that starts a helper's work says who does it, so it is not read as the owner's own next step:
 * "Review launch items" by Coshani reads "Coshani review launch items". A word in capitals (API, iPhone) keeps them.
 */
export function byWho(name: string | undefined, label: string): string {
  if (!name) return label;
  const first = /^[A-Z][a-z]*\b/.test(label) ? label[0]!.toLowerCase() + label.slice(1) : label;
  return `${name} ${first}`;
}

/** What a held option sends: it alone for one choice; with several, everything ticked with it, and the words typed. */
export function heldPicks(options: string[], picked: string[], own: string, held: string, several?: boolean): string[] {
  if (!several) return [held];
  return [...options.filter((o) => o === held || picked.includes(o)), ...(own.trim() ? [own.trim()] : [])];
}

/** `doer`: the name of who an offer's options set to work. The answer sent is the option as it was. */
export function Choices({ options, several, doer, onAnswer }: { options: string[]; several?: boolean; doer?: string; onAnswer: (picks: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [own, setOwn] = useState("");
  const sendButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!several && picked.length) sendButton.current?.focus({ preventScroll: true });
  }, [picked, several]);

  const picks = [...options.filter((o) => picked.includes(o)), ...(own.trim() ? [own.trim()] : [])];
  const send = (): void => { if (picks.length) onAnswer(picks); };
  // Holding an option: it fills as it is held, and full it is picked and sent. Let go early, it is a press as ever.
  const [holding, setHolding] = useState<string | null>(null);
  const hold = useRef<{ timer?: ReturnType<typeof setTimeout>; sentAt?: number }>({});
  useEffect(() => () => clearTimeout(hold.current.timer), []);
  const letGo = (): void => { clearTimeout(hold.current.timer); setHolding(null); };
  const holdDown = (option: string, e: PointerEvent): void => {
    if (e.button !== 0) return;
    letGo();
    setHolding(option);
    hold.current.timer = setTimeout(() => {
      hold.current.sentAt = Date.now();
      setHolding(null);
      onAnswer(heldPicks(options, picked, own, option, several));
    }, HOLD_MS);
  };
  const press = (option: string): void => {
    // The click that ends a hold that sent is not a press of its own.
    if (Date.now() - (hold.current.sentAt ?? 0) < 1500) return;
    select(option);
  };
  const select = (option: string): void => {
    if (several) setPicked((p) => p.includes(option) ? p.filter((o) => o !== option) : [...p, option]);
    else { setOwn(""); setPicked([option]); }
  };
  return (
    <div className="choices" data-several={several || undefined}>
      <div className="choices-options">
        {options.map((o) => o !== PASS
          ? <button type="button" key={o} className="egg-button" aria-pressed={picked.includes(o)} data-holding={holding === o || undefined} style={{ "--hold": `${HOLD_MS}ms` } as CSSProperties}
              onPointerDown={(e) => holdDown(o, e)} onPointerUp={letGo} onPointerLeave={letGo} onPointerCancel={letGo} onContextMenu={(e) => holding && e.preventDefault()} onClick={() => press(o)}>{several && <span className="choices-tick" aria-hidden>{picked.includes(o) && <Icon name="check" size={11} />}</span>}{byWho(doer, o)}</button>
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
