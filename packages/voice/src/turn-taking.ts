// Turn-taking for the local ears: when the user's pause is long enough to send what they said, and when their
// speech over a reply is clear enough to hold it. Time and transcripts are passed in, so it is pure.
import { speech } from "./bubbles.ts";

/** How long the quiet after a finished stretch of speech must last before the turn is sent. */
export const TURN_PAUSE_MS = 700;
/** How many words make speech over a reply count as the user talking, not a noise. */
export const CLEAR_WORDS = 3;

export type TurnOut =
  /** The user's words so far, for showing live. */
  | { type: "draft"; text: string }
  /** The user is talking over a reply: stop showing more of it. `mark` is what had been shown. */
  | { type: "hold"; mark: string }
  /** It was a noise after all: show the reply again. */
  | { type: "release" }
  /** The user finished. `heard` is set when they spoke over a reply: what they had read of it. */
  | { type: "turn"; text: string; heard?: string };

export type TurnTaker = {
  speechStart(now: number): TurnOut[];
  /** A transcript of the stretch being spoken, so far. */
  interim(text: string, now: number): TurnOut[];
  /** The detector says the stretch is over. Its transcript follows with `segment`. */
  speechEnd(now: number): TurnOut[];
  /** The transcript of a finished stretch. Empty when nothing was said. */
  segment(text: string, now: number): TurnOut[];
  /** The detector heard a start that was too short to be speech. */
  misfire(now: number): TurnOut[];
  tick(now: number): TurnOut[];
  /** Forget everything: muted or closed. */
  reset(): TurnOut[];
};

/** Different words, so a transcriber stuck on one word ("make make make") does not count as several. */
const count = (text: string) => new Set(text.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(Boolean)).size;

export function turnTaker(options: {
  /** Is a hatchling's reply in flight. */
  replying: () => boolean;
  /** What of that reply has been shown. */
  shown: () => string;
  pauseMs?: number;
  clearWords?: number;
}): TurnTaker {
  const pause = options.pauseMs ?? TURN_PAUSE_MS;
  const clear = options.clearWords ?? CLEAR_WORDS;
  let parts: string[] = [];
  let partial = "";
  let speaking = false;
  /** Stretches whose transcript has not arrived. */
  let waiting = 0;
  let quietSince: number | null = null;
  let mark: string | null = null;

  const said = () => [...parts, partial].filter(Boolean).join(" ");
  /** Enough clear words over a reply holds it, once. */
  const hold = (question = false): TurnOut[] => {
    if (mark !== null || !options.replying() || (!question && count(said()) < clear)) return [];
    mark = options.shown();
    return [{ type: "hold", mark }];
  };
  const idle = () => !speaking && waiting === 0;
  const clearAll = (): TurnOut[] => {
    const held = mark !== null;
    parts = []; partial = ""; mark = null; quietSince = null;
    return [{ type: "draft", text: "" }, ...(held ? [{ type: "release" } as const] : [])];
  };

  return {
    speechStart() {
      speaking = true;
      quietSince = null;
      return [];
    },
    interim(text) {
      if (!speaking) return [];
      partial = speech(text);
      return [{ type: "draft", text: said() }, ...hold()];
    },
    speechEnd(now) {
      speaking = false;
      waiting++;
      quietSince = now;
      return [];
    },
    segment(text, now) {
      waiting = Math.max(0, waiting - 1);
      // The words of a stretch replace what was guessed while it was spoken.
      if (!speaking) partial = "";
      const words = speech(text);
      if (words) parts.push(words);
      quietSince ??= now;
      return [{ type: "draft", text: said() }, ...hold(/[?？]$/.test(words))];
    },
    misfire(now) {
      speaking = false;
      partial = "";
      quietSince ??= now;
      return [{ type: "draft", text: said() }];
    },
    tick(now) {
      if (!idle() || quietSince === null || now - quietSince < pause) return [];
      const text = parts.join(" ");
      // A word or two over a reply is a noise or an aside, not a turn: the reply goes on.
      if (!text || (mark === null && options.replying() && count(text) < clear && !/[?？]$/.test(text))) return parts.length || mark !== null ? clearAll() : ((quietSince = null), []);
      const heard = mark;
      parts = []; partial = ""; mark = null; quietSince = null;
      return [{ type: "draft", text: "" }, { type: "turn", text, ...(heard !== null ? { heard } : {}) }];
    },
    reset() {
      speaking = false;
      waiting = 0;
      return clearAll();
    },
  };
}
