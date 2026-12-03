import { describe, expect, it } from "vitest";
import { BANDS, bandsOfFrame } from "../src/bands.ts";

const tone = (hz: number, amp: number, rate = 16_000, n = 512) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate));

describe("bands", () => {
  it("a pitch is loudest in its own band", () => {
    for (const [hz, band] of [[110, 0], [700, 4], [2000, 6], [3800, 7]] as const) {
      const into = new Float32Array(BANDS);
      bandsOfFrame(tone(hz, 0.3), 16_000, into);
      expect(into.indexOf(Math.max(...into))).toBe(band);
      expect(into[band]).toBeGreaterThan(0.6);
    }
  });

  it("silence is nothing", () => {
    const into = new Float32Array(BANDS).fill(1);
    bandsOfFrame(new Float32Array(512), 16_000, into);
    expect([...into].every((b) => b === 0)).toBe(true);
  });
});
