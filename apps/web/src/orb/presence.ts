// Whether the hatchling you talk to is in front of you at home, and how it holds itself there. Opal comes up as
// an orb and a helper as its own body: while you talk to it, while it listens, while it speaks. Once it starts on
// something it shows that for a moment and goes back down to the line, where its cursor does the work.
// Opal waits up front by default. A click outside puts it back by the line until the room has been idle.
// No DOM in here: the same inputs always give the same answer, so it is tested as it runs.

/** `away` is down by the line. Every other mode is in front of the room. */
export type Mode = "away" | "idle" | "listening" | "thinking" | "talking" | "working";

export type Inputs = {
  /** Home is in view, the room clear in it: no page, canvas, record or sheet, and not scrolled down to the tiles. */
  home: boolean;
  /** Opal is the one at the line, ready to talk even with the conversation closed. */
  opal?: boolean;
  /** There is no helper yet, so Opal also shows its work in the room. */
  alone?: boolean;
  /** An outside click put Opal back by the line until this time, in ms. */
  dismissedUntil?: number;
  /** The conversation is open. */
  chat: boolean;
  /** The owner is speaking, or typing into the line. */
  listening: boolean;
  /** It is speaking aloud, or its words are being written. */
  talking: boolean;
  /** A run of its own is in flight. */
  busy: boolean;
  /** When that run last used a tool, in ms. 0 while it has used none. */
  doing: number;
  now: number;
};

/** How long it stays up after the last word, so a pause between turns does not send it away. */
export const LINGER_MS = 2400;
export const HOME_RETURN_MS = 5000;

export type Presence = {
  /** The mode for these inputs, and how long until time alone could change it (Infinity when it cannot). */
  step(i: Inputs): { mode: Mode; again: number };
  reset(): void;
};

/** `workMs`: how long it shows that it has started on something before it goes down. */
export function createPresence(workMs = 1000): Presence {
  let mode: Mode = "away";
  /** When it last listened or spoke. */
  let active = -Infinity;
  /** When the work it is showing began to show, and whether that showing is over. */
  let workAt = 0;
  let worked = false;
  const set = (m: Mode, again = Infinity) => { mode = m; return { mode, again }; };
  return {
    reset() { mode = "away"; active = -Infinity; workAt = 0; worked = false; },
    step(i) {
      if (!i.home) { worked = false; return set("away"); }
      const until = i.dismissedUntil ?? 0;
      if (i.now < until) return set("away", until - i.now);
      const working = i.busy && i.doing > 0;
      if (!working) worked = false;
      if (i.listening) { active = i.now; worked = false; return set("listening"); }
      if (i.talking) { active = i.now; worked = false; return set("talking"); }
      if (i.alone) return set(working ? "working" : i.busy ? "thinking" : "idle");
      if (working) {
        // Found already at work, it is left by the line. Seen starting, it shows the work for a moment first.
        if (mode === "away" || worked) return set("away");
        if (mode !== "working") workAt = i.now;
        const left = workAt + workMs - i.now;
        if (left > 0) return set("working", left);
        worked = true;
        return set("away");
      }
      const lingering = i.now - active < LINGER_MS;
      // Thinking keeps it where it is: up if you were talking to it, down if it began on its own.
      if (i.busy) return i.chat || lingering || (mode !== "away" && mode !== "working") ? set("thinking") : set("away");
      if (i.chat || i.opal) return set("idle");
      return lingering ? set("idle", active + LINGER_MS - i.now) : set("away");
    },
  };
}
