import { describe, expect, it } from "vitest";
import { createVeil, HOLD_MS, WAIT_MS } from "../src/orb/veil.ts";

describe("the veil while the voice loads", () => {
  it("shows nothing for a quick start", () => {
    const v = createVeil();
    expect(v.step({ loading: true, now: 0 })).toEqual({ up: false, again: WAIT_MS });
    expect(v.step({ loading: true, now: WAIT_MS - 50 })).toEqual({ up: false, again: 50 });
    expect(v.step({ loading: false, now: WAIT_MS - 10 })).toEqual({ up: false, again: Infinity });
    // The next start waits its own time.
    expect(v.step({ loading: true, now: 5000 }).up).toBe(false);
  });

  it("comes up for a slow one, and stays long enough to be seen", () => {
    const v = createVeil();
    v.step({ loading: true, now: 0 });
    expect(v.step({ loading: true, now: WAIT_MS })).toEqual({ up: true, again: Infinity });
    // Ready a moment after it came up: it holds, then goes.
    expect(v.step({ loading: false, now: WAIT_MS + 100 })).toEqual({ up: true, again: HOLD_MS - 100 });
    expect(v.step({ loading: false, now: WAIT_MS + HOLD_MS })).toEqual({ up: false, again: Infinity });
  });

  it("goes at once when the loading was long", () => {
    const v = createVeil();
    v.step({ loading: true, now: 0 });
    v.step({ loading: true, now: WAIT_MS });
    expect(v.step({ loading: false, now: 9000 }).up).toBe(false);
  });

  it("stays away once put away, until the next start", () => {
    const v = createVeil();
    v.step({ loading: true, now: 0 });
    expect(v.step({ loading: true, now: 400 }).up).toBe(true);
    v.letGo();
    expect(v.step({ loading: true, now: 500 }).up).toBe(false);
    expect(v.step({ loading: true, now: 60_000 }).up).toBe(false);
    expect(v.step({ loading: false, now: 60_100 }).up).toBe(false);
    v.step({ loading: true, now: 70_000 });
    expect(v.step({ loading: true, now: 70_000 + WAIT_MS }).up).toBe(true);
  });

  it("put away while it holds, it goes", () => {
    const v = createVeil();
    v.step({ loading: true, now: 0 });
    v.step({ loading: true, now: WAIT_MS });
    v.step({ loading: false, now: WAIT_MS + 50 });
    v.letGo();
    expect(v.step({ loading: false, now: WAIT_MS + 60 }).up).toBe(false);
  });
});
