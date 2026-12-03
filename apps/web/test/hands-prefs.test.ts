import { describe, expect, it } from "vitest";
import { handButtonDoes, handsCamera, handsPointHand, handsReady, markHandsReady, type PrefStore, setHandsCamera, setHandsPointHand } from "../src/hands-prefs.ts";

function memory(): PrefStore {
  const kept = new Map<string, string>();
  return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); }, removeItem: (k) => { kept.delete(k); } };
}
const blocked: PrefStore = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };

describe("the hand button", () => {
  it("shows the sheet the first time, and only then", () => {
    const s = memory();
    expect(handButtonDoes(false, s)).toBe("sheet");
    markHandsReady(s);
    expect(handButtonDoes(false, s)).toBe("start");
    expect(handButtonDoes(false, s)).toBe("start");
  });

  it("turns hands off when they are on, set up or not", () => {
    const s = memory();
    expect(handButtonDoes(true, s)).toBe("stop");
    markHandsReady(s);
    expect(handButtonDoes(true, s)).toBe("stop");
  });

  it("shows the sheet when nothing can be remembered", () => {
    markHandsReady(blocked);
    expect(handsReady(blocked)).toBe(false);
    expect(handButtonDoes(false, blocked)).toBe("sheet");
  });
});

describe("what is remembered about hands", () => {
  it("keeps the camera picked, and forgets it when told", () => {
    const s = memory();
    expect(handsCamera(s)).toBeUndefined();
    setHandsCamera("cam-2", s);
    expect(handsCamera(s)).toBe("cam-2");
    setHandsCamera(null, s);
    expect(handsCamera(s)).toBeUndefined();
  });

  it("has the right hand point until they are swapped", () => {
    const s = memory();
    expect(handsPointHand(s)).toBe("Right");
    setHandsPointHand("Left", s);
    expect(handsPointHand(s)).toBe("Left");
    expect(handsPointHand(blocked)).toBe("Right");
  });
});
