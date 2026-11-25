// Text on a card that you can change where it is. Click, type, then Enter or click away to keep it; Escape puts it back.
import type { Card, CardContent } from "@egg/schema";
import { useEffect, useRef } from "react";
import { post } from "../api.ts";
import { getState, setState, toast } from "../state.ts";

/** Saves a change to a card's content. The daemon replaces the card, and the stream brings it back. */
export function saveCard(card: Card, patch: Partial<CardContent>): void {
  // Built on the newest copy and shown at once, so a second change made before the first comes back keeps both.
  const latest = getState().cards.find((c) => c.id === card.id) ?? card;
  const next = { ...latest, content: { ...latest.content, ...patch } };
  setState((s) => ({ cards: s.cards.map((c) => (c.id === next.id ? next : c)) }));
  void post("/api/cards", { card: next }).catch((e: Error) => toast(e.message));
}

export function Editable({ value, onSave, className, multiline = false, label, focus = false, onLeave }: { value: string; onSave: (next: string) => void; className?: string; multiline?: boolean; label: string; focus?: boolean; onLeave?: (next: string) => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  // A note just put down opens for typing at once.
  // It is hidden until the canvas has measured and placed it, so focus is tried again for a few frames.
  useEffect(() => {
    if (!focus) return;
    let tries = 0, raf = 0;
    const tryFocus = () => { const el = ref.current; if (!el) return; el.focus(); if (document.activeElement !== el && ++tries < 30) raf = requestAnimationFrame(tryFocus); };
    raf = requestAnimationFrame(tryFocus);
    return () => cancelAnimationFrame(raf);
  }, [focus]);
  return (
    <span ref={ref} key={value} className={className} data-editable contentEditable="plaintext-only" suppressContentEditableWarning spellCheck={false} role="textbox" aria-label={label} aria-multiline={multiline || undefined}
      onKeyDown={(e) => {
        if (e.key === "Escape") { e.currentTarget.textContent = value; e.currentTarget.blur(); e.stopPropagation(); }
        else if (e.key === "Enter" && (!multiline || !e.shiftKey)) { e.preventDefault(); e.currentTarget.blur(); }
      }}
      onBlur={(e) => { const next = (e.currentTarget.textContent ?? "").trim(); if (next !== value.trim()) onSave(next); onLeave?.(next); }}>
      {value}
    </span>
  );
}
