// How loud the voice of whoever is in front is now, for what moves with it.
import { levels } from "../stage/voice.ts";

/** How loud its own voice is now. Words written with no voice still move it, in the rhythm of speech. */
export function spoken(t: number): number {
  const out = levels().out;
  return out > 0.02 ? out : 0.3 + 0.3 * Math.abs(Math.sin(t * 9.1) * Math.sin(t * 2.7 + 1));
}
