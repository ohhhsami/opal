// Groups transcript fragments into bubbles: one short sentence each, at most about 16 words.
export const MAX_WORDS = 16;
export const PAUSE_MS = 900;

export type Who = "user" | "hatchling";
export type BubbleText = { who: Who; text: string };

/** Sentence-ending punctuation that is followed by white space. */
const END = /[.!?…]+["')\]»”’]*(?=\s)/;
const CLAUSE = /[,;:—–]$/;

/** Sounds the transcriber marks in brackets ("[breath]", "[exhale]") are not words. */
const TAG = /\[[^\][]*\]/g;
const OPEN_TAG = /\[[^\]]*$/;
/** A bubble's text with every bracketed sound taken out, or "" if nothing said is left. */
export function speech(text: string): string {
  const out = text.replace(TAG, " ").replace(OPEN_TAG, "").replace(/[[\]]/g, "").replace(/\s+/g, " ").trim();
  return /[\p{L}\p{N}]/u.test(out) ? out : "";
}

const words = (text: string): string[] => text.trim().split(/\s+/).filter(Boolean);

/** Where to cut `list` so the first part has at most `max` words, preferring a clause break near `target`. */
function cut(list: string[], max: number, target: number): number {
  const hi = Math.min(max, list.length - 1);
  for (let i = hi; i >= Math.max(3, target - 4); i--) if (CLAUSE.test(list[i - 1]!)) return i;
  return Math.min(target, hi);
}

/** One sentence into pieces of at most `max` words, evenly sized. */
export function splitLong(sentence: string, max = MAX_WORDS): string[] {
  let rest = words(sentence);
  const out: string[] = [];
  while (rest.length > max) {
    const target = Math.ceil(rest.length / Math.ceil(rest.length / max));
    const at = cut(rest, max, target);
    out.push(rest.slice(0, at).join(" "));
    rest = rest.slice(at);
  }
  if (rest.length) out.push(rest.join(" "));
  return out;
}

/** The first sentence and what follows it. The rest is empty when there is one sentence or none. */
export function firstSentence(text: string): [head: string, rest: string] {
  const m = END.exec(text);
  if (!m) return [text.trim(), ""];
  const end = m.index + m[0].length;
  return [text.slice(0, end).trim(), text.slice(end).trim()];
}

/** Finished text into bubbles. */
export function toBubbles(text: string, max = MAX_WORDS): string[] {
  const out: string[] = [];
  let rest = text.replace(/\s+/g, " ").trim();
  while (rest) {
    const [head, tail] = firstSentence(rest);
    out.push(...splitLong(head, max));
    rest = tail;
  }
  return out;
}

export type Bubbler = {
  /** Add a fragment exactly as received. Returns the bubbles it completed. */
  push(who: Who, delta: string, now: number): BubbleText[];
  /** Call on a timer. Closes a bubble after a pause. */
  tick(now: number): BubbleText[];
  flush(who?: Who): BubbleText[];
  /** The unfinished text, for showing live. */
  draft(who: Who): string;
};

/** A streaming grouper for both sides of the conversation. Time is passed in, so it is pure. */
export function bubbler(options: { maxWords?: number; pauseMs?: number } = {}): Bubbler {
  const max = options.maxWords ?? MAX_WORDS;
  const pause = options.pauseMs ?? PAUSE_MS;
  const text: Record<Who, string> = { user: "", hatchling: "" };
  const last: Record<Who, number> = { user: 0, hatchling: 0 };
  const emit = (who: Who, pieces: string[]): BubbleText[] => pieces.map(speech).filter(Boolean).map((piece) => ({ who, text: piece }));

  function flush(who?: Who): BubbleText[] {
    if (!who) return [...flush("user"), ...flush("hatchling")];
    const pieces = toBubbles(text[who], max);
    text[who] = "";
    return emit(who, pieces);
  }

  return {
    push(who, delta, now) {
      text[who] = (text[who] + delta).replace(TAG, " ");
      last[who] = now;
      const out: string[] = [];
      for (let m = END.exec(text[who]); m; m = END.exec(text[who])) {
        const end = m.index + m[0].length;
        out.push(...splitLong(text[who].slice(0, end), max));
        text[who] = text[who].slice(end);
      }
      // A run with no sentence end: close a bubble once it is clearly over the limit.
      // Never while a bracketed sound is still open, so it is not cut in half.
      for (let list = words(text[who]); list.length > max + 4 && !OPEN_TAG.test(text[who]); list = words(text[who])) {
        const at = cut(list, max, max);
        out.push(list.slice(0, at).join(" "));
        text[who] = list.slice(at).join(" ") + (/\s$/.test(text[who]) ? " " : "");
      }
      return emit(who, out);
    },
    tick(now) {
      const out: BubbleText[] = [];
      for (const who of ["user", "hatchling"] as const) if (text[who].trim() && now - last[who] >= pause) out.push(...flush(who));
      return out;
    },
    flush,
    draft: (who) => speech(text[who]),
  };
}
