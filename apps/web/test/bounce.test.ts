import { describe, expect, it } from "vitest";
import { createBounce } from "../src/orb/bounce.ts";

const run = (b: ReturnType<typeof createBounce>, seconds: number): number[] => {
  const at: number[] = [];
  for (let i = 0; i < seconds * 60; i++) at.push(b.step(1 / 60).at);
  return at;
};

describe("the orb's bounce", () => {
  it("stays where it is until it is struck", () => {
    const b = createBounce();
    expect(run(b, 1).every((a) => a === 0)).toBe(true);
  });

  it("goes down, comes up past where it was, and settles", () => {
    const b = createBounce();
    b.hit();
    const at = run(b, 3);
    const down = Math.max(...at), up = Math.min(...at);
    expect(down).toBeGreaterThan(0.7);
    expect(down).toBeLessThan(1.2);
    expect(up).toBeLessThan(-0.3);
    expect(at.indexOf(down)).toBeLessThan(at.indexOf(up));
    expect(at.at(-1)).toBe(0);
  });

  it("is never thrown far by many strikes at once", () => {
    const b = createBounce();
    for (let i = 0; i < 12; i++) b.hit();
    expect(Math.max(...run(b, 2))).toBeLessThanOrEqual(1.5);
  });
});
