// The world and an open publication give the rail its gutter back when the pointer reaches the left edge.
import { useCallback, useEffect, useRef, useState } from "react";

const AFTER = 1800;

export function useTuck(active: boolean) {
  const [tucked, setTucked] = useState(false);
  const surface = useRef<HTMLDivElement>(null);
  const can = active && typeof matchMedia === "function" && matchMedia("(hover: hover) and (pointer: fine)").matches;

  const show = useCallback(() => setTucked(false), []);

  // Poll the frame container because pointer events inside an iframe stay in its document.
  useEffect(() => {
    const el = surface.current;
    if (!can || !el) { setTucked(false); return; }
    let since = 0;
    const id = setInterval(() => {
      if (!el.matches(":hover") || document.activeElement?.matches(".rail :focus-visible")) { since = 0; return; }
      since ||= performance.now();
      if (performance.now() - since >= AFTER) setTucked(true);
    }, 250);
    return () => clearInterval(id);
  }, [can]);

  useEffect(() => {
    if (!can) return;
    const onFocus = (e: FocusEvent) => { if ((e.target as Element | null)?.closest?.(".rail")) show(); };
    addEventListener("focusin", onFocus);
    return () => removeEventListener("focusin", onFocus);
  }, [can, show]);

  return { tucked: tucked && can, surface, show };
}
