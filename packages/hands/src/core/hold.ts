// Hold timers: a value must persist before it is believed.

export type Hold<T> = { update(raw: T, tMs: number): T; value(): T };

/**
 * A new value replaces the stable one only after it has been seen without a
 * break for `onMs`, or for `offMs` when the new value is `off`.
 */
export function createHold<T>(off: T, onMs: number, offMs: number): Hold<T> {
  let stable = off;
  let pending = off;
  let since = 0;
  return {
    update(raw, tMs) {
      if (raw === stable) {
        pending = raw;
        return stable;
      }
      if (raw !== pending) {
        pending = raw;
        since = tMs;
      }
      if (tMs - since >= (raw === off ? offMs : onMs)) stable = raw;
      return stable;
    },
    value: () => stable,
  };
}
