// Whether the loading veil is up while the voice gets ready to hear you (Loading.tsx). A start that is quick shows
// nothing, one that is seen stays long enough to be read, and a press lets it go while the loading carries on.
// No DOM in here: the same inputs always give the same answer, so it is tested as it runs.

/** A start quicker than this shows nothing. */
export const WAIT_MS = 300;
/** Once up, it stays at least this long, so it never flickers. */
export const HOLD_MS = 700;

export type Veil = {
  /** Whether it is up, and how long until time alone could change that (Infinity when it cannot). */
  step(i: { loading: boolean; now: number }): { up: boolean; again: number };
  /** The owner put it away: it stays down until the next start. */
  letGo(): void;
};

export function createVeil(waitMs = WAIT_MS, holdMs = HOLD_MS): Veil {
  /** When this loading began, when the veil came up for it, and whether it was put away. */
  let since: number | null = null;
  let upAt: number | null = null;
  let gone = false;
  return {
    letGo() { gone = true; upAt = null; },
    step({ loading, now }) {
      if (loading) {
        since ??= now;
        if (gone) return { up: false, again: Infinity };
        if (upAt === null) {
          const left = since + waitMs - now;
          if (left > 0) return { up: false, again: left };
          upAt = now;
        }
        return { up: true, again: Infinity };
      }
      since = null;
      gone = false;
      if (upAt === null) return { up: false, again: Infinity };
      const left = upAt + holdMs - now;
      if (left > 0) return { up: true, again: left };
      upAt = null;
      return { up: false, again: Infinity };
    },
  };
}
