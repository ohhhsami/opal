// A yes or no the owner pressed, while Egg carries it out. The pressed button shows it is working, the others wait,
// and a refusal says why in a few words where it was pressed. Nothing is left looking frozen.
import { useEffect, useRef, useState } from "react";

/** After this long the pressed button says Egg is still at it. */
const SLOW_MS = 6000;
/** After this long the page stops waiting. The work may still finish, and then the item goes on its own. */
const GIVE_UP_MS = 90_000;

export type Pressing = {
  /** The button pressed, while it is being carried out. */
  busy: string | null;
  /** It is taking long. */
  slow: boolean;
  /** Why the last press did not go through. */
  error: string | null;
  press: (key: string, work: () => Promise<unknown>) => void;
  /** Props for a button that is one of the choices. */
  button: (key: string) => { disabled: boolean; "aria-busy": boolean | undefined; "data-busy": true | undefined };
};

export function usePressing(): Pressing {
  const [busy, setBusy] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const press = (key: string, work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(key); setSlow(false); setError(null);
    const slowTimer = setTimeout(() => live.current && setSlow(true), SLOW_MS);
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, no) => { giveUp = setTimeout(() => no(new Error("Opal did not answer. It may still finish")), GIVE_UP_MS); });
    void Promise.race([work(), late])
      .catch((e: Error) => { if (live.current) setError(e.message || "That did not work"); })
      .finally(() => { clearTimeout(slowTimer); clearTimeout(giveUp); if (live.current) { setBusy(null); setSlow(false); } });
  };
  const button = (key: string) => ({ disabled: !!busy, "aria-busy": busy === key || undefined, "data-busy": busy === key ? true as const : undefined });
  return { busy, slow, error, press, button };
}

/** What the press came to, in a few words: still working, or why not. Nothing while all is well. */
export function PressNote({ p }: { p: Pressing }) {
  if (p.error) return <span className="egg-press-note" data-tone="red" role="alert">{p.error}</span>;
  if (p.busy && p.slow) return <span className="egg-press-note" role="status">Still working</span>;
  return null;
}
