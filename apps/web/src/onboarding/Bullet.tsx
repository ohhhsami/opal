// One line of a setup step (plan/48-onboarding.md): its lit sign, one sentence, why it is worth doing or how it
// stands, and the one thing to press.
import { type ReactNode, useEffect, useRef } from "react";
import { InfoHint } from "./InfoHint.tsx";
import { type GlyphName, type GlyphState, paintGlyph } from "./glyphs.ts";

/** A sign on its orb, drawn by the shader in glyphs.ts. */
export function Glyph({ name, state, size = 40 }: { name: GlyphName; state: GlyphState; size?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef({ glyph: name, state });
  now.current = { glyph: name, state };
  useEffect(() => paintGlyph(canvas.current!, () => now.current), []);
  return <canvas ref={canvas} className="onb-glyph" data-state={state} width={size * 3} height={size * 3} style={{ width: size, height: size }} aria-hidden />;
}

export function Bullet({ glyph, state, text, why, warn, note, wait, action, onAction, busy, info, children }: {
  glyph: GlyphName; state: GlyphState; text: string;
  /** What it is good for, until it is done or there is a note to show in its place. */
  why?: string | null;
  /** What to take care over, until it is done. */
  warn?: string | null;
  /** Detail revealed only on hover, focus or a touch. */
  info?: { label: string; text: string };
  /** A word or two on how it stands: a plan, a share, why not. */
  note?: string | null;
  /** What it waits for, where its button would be. */
  wait?: string | null;
  action?: string | null; onAction?: () => void; busy?: boolean; children?: ReactNode;
}) {
  return (
    <li className="onb-bullet" data-state={state}>
      <div className="onb-bullet-row">
        <Glyph name={state === "done" ? "check" : glyph} state={state} />
        <span className="onb-bullet-what">
          <span className="onb-bullet-text">{text}{info && <> <InfoHint {...info} /></>}</span>
          {(note || (state !== "done" && why)) && <span className="onb-bullet-note">{note || why}</span>}
          {state !== "done" && warn && <span className="onb-bullet-warn">{warn}</span>}
        </span>
        {wait && !action && !busy && <span className="onb-bullet-wait">{wait}</span>}
        {busy && <span className="onb-busy" aria-label="Working" />}
        {action && !busy && <button type="button" className="egg-button" data-tone={state === "active" || state === "failed" ? "accent" : undefined} onClick={onAction}>{action}</button>}
      </div>
      {children}
    </li>
  );
}

export type Option<T extends string> = { id: T; label: string; pro: string; con: string };

/** A choice between a few things that each have a strength and a price: a card each, both said on it. */
export function Options<T extends string>({ value, options, onChange }: { value: T; options: readonly Option<T>[]; onChange: (id: T) => void }) {
  return (
    <div className="onb-options" role="group">
      {options.map((o) => (
        <button key={o.id} type="button" className="onb-option" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          <b>{o.label}</b>
          <span className="onb-pro"><Glyph name="plus" state="done" size={22} />{o.pro}</span>
          <span className="onb-con"><Glyph name="minus" state="failed" size={22} />{o.con}</span>
        </button>
      ))}
    </div>
  );
}
