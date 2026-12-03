import { describe, expect, it } from "vitest";
import { createNod } from "../src/orb/nod.ts";

/** Runs a voice through the nod at 60 frames a second and gives every frame's dip. */
function run(voice: (t: number) => number, seconds: number, talking = true): number[] {
  const nod = createNod();
  const out: number[] = [];
  for (let i = 0; i < seconds * 60; i++) out.push(nod.step(1 / 60, i / 60, talking, voice(i / 60)).at);
  return out;
}
/** Three words a second: loud for the first half of each, quiet for the rest. */
const words = (t: number) => ((t * 3) % 1 < 0.5 ? 0.6 : 0.05);
const dips = (at: number[]) => at.filter((v, i) => i > 0 && i < at.length - 1 && v > 0.25 && v >= at[i - 1]! && v > at[i + 1]!).length;

describe("nodding with the words", () => {
  it("dips once for each word and comes back up between them", () => {
    const at = run(words, 4);
    expect(dips(at)).toBeGreaterThanOrEqual(10);
    expect(dips(at)).toBeLessThanOrEqual(13);
    expect(Math.max(...at)).toBeLessThanOrEqual(1.2);
    expect(Math.min(...at)).toBeLessThan(0.12);
  });

  it("holds still for a voice that does not change, and when it is not the one speaking", () => {
    expect(dips(run(() => 0.6, 3).slice(60))).toBe(0);
    expect(Math.max(...run(words, 3, false).map(Math.abs))).toBeLessThan(0.01);
  });

  it("marks the step each word begins on, for the orb's waves, and only that step", () => {
    const nod = createNod();
    const marks: number[] = [];
    for (let i = 0; i < 240; i++) { const w = nod.step(1 / 60, i / 60, true, words(i / 60)).word; if (w > 0) marks.push(w); }
    expect(marks.length).toBeGreaterThanOrEqual(10);
    expect(marks.length).toBeLessThanOrEqual(13);
    expect(Math.max(...marks)).toBeLessThanOrEqual(1);
    expect(nod.step(1 / 60, 5, false, 0.6).word).toBe(0);
  });

  it("settles level once the words stop", () => {
    const nod = createNod();
    for (let i = 0; i < 120; i++) nod.step(1 / 60, i / 60, true, words(i / 60));
    let last = { at: 1, speed: 1 };
    for (let i = 120; i < 240; i++) last = { ...nod.step(1 / 60, i / 60, false, 0) };
    expect(Math.abs(last.at)).toBeLessThan(0.01);
    expect(last.speed).toBeLessThan(0.01);
  });
});
