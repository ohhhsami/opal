// The name of an icon, shown when you rest on it. One layer serves every button that has no words of its own:
// it reads the button's label, so a new icon button gets its name with nothing more to write. A name, never
// a sentence.
import { useEffect, useRef, useState } from "react";

const WAIT_MS = 380;
/** Having just read one name, the next appears at once. */
const WARM_MS = 700;
const GAP = 9;

type Tip = { text: string; keys: string | null; x: number; y: number; right: boolean };

/** The thing under the pointer that has a name but does not show it. */
function named(from: EventTarget | null): HTMLElement | null {
  const el = (from as Element | null)?.closest?.<HTMLElement>("[data-tip], button[aria-label], [role='tab'][aria-label], [role='button'][aria-label], a[aria-label]");
  if (!el || el.hasAttribute("disabled")) return null;
  const text = (el.dataset.tip ?? el.getAttribute("aria-label") ?? "").trim();
  // A button that already says its name needs no second copy of it.
  if (!text || (!el.dataset.tip && (el.textContent ?? "").trim().toLowerCase().includes(text.toLowerCase()))) return null;
  return el;
}

function place(el: HTMLElement): Tip {
  const r = el.getBoundingClientRect();
  const text = (el.dataset.tip ?? el.getAttribute("aria-label") ?? "").trim();
  const keys = el.dataset.keys ?? null;
  if (el.closest<HTMLElement>("[data-tip-side]")?.dataset.tipSide === "right") return { text, keys, x: r.right + GAP, y: r.top + r.height / 2 - 13, right: true };
  const below = r.bottom + GAP + 30 < innerHeight;
  return { right: false, text, keys: el.dataset.keys ?? null, x: r.left + r.width / 2, y: below ? r.bottom + GAP : r.top - GAP - 26 };
}

export function Tips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const [on, setOn] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let over: HTMLElement | null = null;
    // Keyboard focus can reveal the tip before the rail has finished expanding.
    const resize = new ResizeObserver(() => { if (over?.isConnected) setTip(place(over)); });
    let lastShown = -Infinity;
    // After a press, the thing pressed stays quiet until the pointer has been somewhere else.
    let pressed: string | null = null;
    const label = (el: HTMLElement) => el.dataset.tip ?? el.getAttribute("aria-label") ?? "";
    const hide = () => { if (timer) clearTimeout(timer); timer = null; resize.disconnect(); if (over) lastShown = performance.now(); over = null; setOn(false); };
    const show = (el: HTMLElement, wait: number) => {
      if (el === over) return;
      if (timer) clearTimeout(timer);
      resize.disconnect();
      over = el;
      timer = setTimeout(() => { if (over !== el || !el.isConnected) return; setTip(place(el)); setOn(true); resize.observe(el); lastShown = performance.now(); }, wait);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = named(e.target);
      if (!el) { pressed = null; if (over) hide(); return; }
      if (label(el) === pressed) return;
      pressed = null;
      show(el, performance.now() - lastShown < WARM_MS ? 0 : WAIT_MS);
    };
    const focus = (e: FocusEvent) => { const el = named(e.target); if (el?.matches(":focus-visible")) show(el, 0); };
    addEventListener("pointerover", move, true);
    const press = (e: PointerEvent) => { const el = named(e.target); pressed = el ? label(el) : null; hide(); };
    addEventListener("pointerdown", press, true);
    addEventListener("keydown", hide, true);
    addEventListener("wheel", hide, { capture: true, passive: true });
    addEventListener("focusin", focus, true);
    addEventListener("focusout", hide, true);
    addEventListener("blur", hide);
    return () => {
      hide();
      removeEventListener("pointerover", move, true);
      removeEventListener("pointerdown", press, true);
      removeEventListener("keydown", hide, true);
      removeEventListener("wheel", hide, { capture: true });
      removeEventListener("focusin", focus, true);
      removeEventListener("focusout", hide, true);
      removeEventListener("blur", hide);
    };
  }, []);

  // Centre it on the icon, then keep it inside the window.
  useEffect(() => {
    if (!tip || !box.current) return;
    if (tip.right) { setLeft(tip.x); return; }
    const w = box.current.offsetWidth;
    setLeft(Math.max(8, Math.min(innerWidth - w - 8, tip.x - w / 2)));
  }, [tip]);

  return <div ref={box} className="tip" role="tooltip" data-on={on || undefined} style={{ transform: `translate3d(${Math.round(left)}px, ${Math.round(tip?.y ?? 0)}px, 0)` }}>{tip?.text}{tip?.keys && <kbd>{tip.keys}</kbd>}</div>;
}
