// What of a reply is said aloud, sentence by sentence as it is written, and how to tell the voice's own sound
// coming back through the microphone from the user. Pure: text in, sentences out.
import { splitLong } from "./bubbles.ts";

/** A long sentence is said in pieces of about this many words, so the first sound comes soon and a pause lands close. */
const SAY_WORDS = 20;

const END = /[.!?…]+["')\]»”’]*(?=\s)|\n+/;

/** A reply with everything not for the ear taken out. A block still being written cuts it there. */
function forEar(text: string): string {
  return text
    .replace(/<canvas>[\s\S]*?<\/canvas>/gi, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<canvas[\s\S]*$/i, "")
    .replace(/```[\s\S]*$/, "")
    .replace(/<[a-z/]*$/i, "");
}

/** One sentence as words only: no marks, links, addresses or table rows. Empty when nothing is left to say. */
export function plain(sentence: string): string {
  if (/^\s*\|/.test(sentence)) return "";
  const out = sentence
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/^\s*(#{1,6}|[-*•>]|\d+[.)])\s+/, "")
    .replace(/[*_~#|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /[\p{L}\p{N}]/u.test(out) ? out : "";
}

export type Sayer = {
  /** The whole reply so far. Returns the sentences that have just been finished. */
  push(reply: string): string[];
  /** The writing has stopped for a moment, as before a tool is used: a last sentence that is whole is given out. */
  settle(): string[];
  /** The reply is over: what is left of it. */
  end(): string[];
  reset(): void;
  /** Everything given out since the last reset, for telling what has already been said. */
  given(): string;
};

export function sayer(): Sayer {
  let text = "";
  let taken = 0;
  let given = "";
  const give = (list: string[]) => { const out = list.map(plain).filter(Boolean).flatMap((s) => splitLong(s, SAY_WORDS)); given += ` ${out.join(" ")}`; return out; };
  return {
    push(reply) {
      const next = forEar(reply);
      // A new reply starts again from nothing.
      if (!next.startsWith(text.slice(0, taken))) taken = 0;
      text = next;
      const out: string[] = [];
      for (let m = END.exec(text.slice(taken)); m; m = END.exec(text.slice(taken))) {
        const end = taken + m.index + m[0].length;
        out.push(text.slice(taken, end));
        taken = end;
      }
      return give(out);
    },
    settle() {
      const rest = text.slice(taken);
      if (!/[.!?…]["')\]»”’]*\s*$/.test(rest)) return [];
      taken = text.length;
      return give([rest]);
    },
    end() {
      const rest = text.slice(taken);
      text = ""; taken = 0;
      return give([rest]);
    },
    reset() { text = ""; taken = 0; given = ""; },
    given: () => given,
  };
}

const wordsOf = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(Boolean);

/** The same words, whatever the marks and spacing. */
export const sameWords = (a: string, b: string) => wordsOf(b).join(" ").includes(wordsOf(a).join(" "));

/** Is what the microphone heard the voice's own words coming back. `said` is what is being spoken, or just was. */
export function isEcho(heard: string, said: string): boolean {
  const h = wordsOf(heard);
  if (!h.length || !said) return false;
  // An echo repeats a phrase in order. A question or correction can reuse nearly every word.
  const s = wordsOf(said);
  const matches = (a: string, b: string) => a === b || (a.length >= 3 && b.length >= 3 && (a + "s" === b || b + "s" === a));
  for (let i = 0; i <= s.length - h.length; i++) {
    if (h.every((word, j) => matches(word, s[i + j]!))) return true;
  }
  return false;
}
