// How loud the voice of whoever is in front is now, for what moves with it.
import { levels } from "../stage/voice.ts";

/** The measured playback level, including silence between words. */
export function spoken(): number {
  return levels().out;
}
