// The words on a thing, typed in place: a new thing opens for typing at once, and a double-click opens one
// again. Enter or a click away keeps them; Escape too. On a sticky note with no size chosen, the words are as
// large as its paper allows.
import type { BoardItem } from "@egg/schema";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { edit, editing, leaveText, onEditing, saveItem } from "./items.ts";

/** Makes the words as large as fit the space their parent gives them. */
function fit(el: HTMLElement): void {
  const room = el.parentElement;
  if (!room) return;
  const pad = parseFloat(getComputedStyle(room).paddingTop) + parseFloat(getComputedStyle(room).paddingBottom);
  const high = room.clientHeight - pad;
  let size = Math.max(12, Math.min(72, Math.min(room.clientWidth, room.clientHeight) / 5.5));
  el.style.fontSize = `${size}px`;
  while (size > 9 && el.offsetHeight > high) { size = Math.max(9, size * 0.93); el.style.fontSize = `${size}px`; }
}

export function Words({ item, className, multiline = true, fits = false, shown }: { item: BoardItem; className: string; multiline?: boolean; fits?: boolean; shown?: string }) {
  const now = useSyncExternalStore(onEditing, editing);
  const on = now?.id === item.id;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!on) return;
    let tries = 0, raf = 0;
    // Tried again for a few frames: it cannot take focus until it has been drawn as typable.
    const go = () => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      if (document.activeElement !== el) { if (++tries < 30) raf = requestAnimationFrame(go); return; }
      const range = document.getSelection();
      range?.selectAllChildren(el);
      range?.collapseToEnd();
    };
    // At once when it can, so the first letter typed after the click lands in it.
    go();
    return () => cancelAnimationFrame(raf);
    // Every request to type is a new one, even for the same thing, so a second double-click focuses again.
  }, [on ? now : null]);
  useLayoutEffect(() => { const el = ref.current; if (!el) return; if (fits) fit(el); else el.style.fontSize = ""; }, [fits, item.text, item.w, item.h, item.bold, item.italic, item.face, on]);
  const text = item.text || shown || "";
  return (
    <div key={text} ref={ref} className={className} contentEditable={on ? "plaintext-only" : false} suppressContentEditableWarning spellCheck={false} role={on ? "textbox" : undefined}
      onInput={fits ? (e) => fit(e.currentTarget) : undefined}
      onKeyDown={(e) => { if (e.key === "Escape" || (e.key === "Enter" && (!multiline || !e.shiftKey))) { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }}
      onBlur={(e) => {
        const typed = (e.currentTarget.innerText ?? "").replace(/\n$/, "");
        // Words decide a text's height: what you see is what is picked.
        if (item.kind === "text") { const h = Math.max(24, Math.round(e.currentTarget.offsetHeight)); if (Math.abs(h - item.h) > 2 && typed.trim()) saveItem(item.id, { h }); }
        leaveText(item.id, typed);
        if (editing()?.id === item.id) edit(null);
      }}>
      {text}
    </div>
  );
}
