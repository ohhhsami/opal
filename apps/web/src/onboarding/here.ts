// Whether the owner is at the page (plan/48-onboarding.md): it is in front, and the pointer, a finger or a key moved
// on it a moment ago. Something worth seeing waits for that, so it is not played to an empty chair.
import { useEffect, useRef } from "react";

/** How long after the last sign of them the owner still counts as there. */
const MOMENT_MS = 6000;
const SIGNS = ["pointermove", "pointerdown", "keydown", "wheel"] as const;

/** Gives a function that runs `then` now if the owner is at the page. If not, `then` runs when they next are. It is
    run again at every sign of them, so it does nothing when there is nothing to do. */
export function useWhenHere(then: () => void): () => void {
  const run = useRef(then);
  run.current = then;
  const seen = useRef(-Infinity);
  useEffect(() => {
    const sign = () => { if (document.visibilityState !== "visible") return; seen.current = performance.now(); run.current(); };
    for (const name of SIGNS) addEventListener(name, sign, { passive: true });
    return () => { for (const name of SIGNS) removeEventListener(name, sign); };
  }, []);
  return useRef(() => { if (document.visibilityState === "visible" && performance.now() - seen.current < MOMENT_MS) run.current(); }).current;
}
