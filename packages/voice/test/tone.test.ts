import { describe, expect, it } from "vitest";
import { TONES, ToneDsp, type ToneParams, toneWorkletSource } from "../src/index.ts";

const RATE = 48_000;
const NEUTRAL: ToneParams = { ratio: 1, bits: 0, hold: 1, ring: 0, ringMix: 0, glitch: 0, wobble: 0 };

function run(p: Partial<ToneParams>, input: Float32Array, seed = 7): Float32Array {
  const dsp = new ToneDsp(RATE, seed), out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += 128) dsp.process(input.subarray(i, i + 128), out.subarray(i, i + 128), { ...NEUTRAL, ...p });
  return out;
}
const sine = (hz: number, seconds = 1) => Float32Array.from({ length: RATE * seconds }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / RATE));
/** The strongest frequency, by correlating with sines around it. */
function pitchOf(x: Float32Array, from: number, to: number): number {
  let best = 0, at = 0;
  const part = x.subarray(RATE * 0.2);
  for (let hz = from; hz <= to; hz += 2) {
    let re = 0, im = 0;
    for (let i = 0; i < part.length; i++) { re += part[i]! * Math.cos((2 * Math.PI * hz * i) / RATE); im += part[i]! * Math.sin((2 * Math.PI * hz * i) / RATE); }
    const m = re * re + im * im;
    if (m > best) { best = m; at = hz; }
  }
  return at;
}

describe("voice tone", () => {
  it("passes the voice through untouched when neutral", () => {
    const x = sine(220, 0.1);
    expect(run({}, x)).toEqual(x);
  });

  it("raises and lowers the pitch", () => {
    // Within the grain rate (about 11 Hz up, 7 Hz down) of the target: the two taps beat on a pure tone.
    expect(Math.abs(pitchOf(run({ ratio: 1.5 }, sine(200)), 150, 450) - 300)).toBeLessThanOrEqual(14);
    expect(Math.abs(pitchOf(run({ ratio: 0.68 }, sine(200)), 80, 300) - 136)).toBeLessThanOrEqual(10);
  });

  it("lilts: the pitch rises and falls around its centre", () => {
    const out = run({ ratio: 1.26, wobble: 1 }, sine(200, 1));
    const still = run({ ratio: 1.26 }, sine(200, 1));
    let differs = 0;
    for (let i = 0; i < out.length; i++) differs += Math.abs(out[i]! - still[i]!);
    expect(differs / out.length).toBeGreaterThan(0.05);
    expect(Math.abs(pitchOf(out, 180, 340) - 252)).toBeLessThanOrEqual(20);
  });

  it("keeps fewer bits and fewer samples", () => {
    const out = run({ bits: 3, hold: 4 }, sine(300, 0.1));
    expect(new Set(out).size).toBeLessThanOrEqual(9);
    for (let i = 0; i < out.length; i += 4) expect(out[i + 1]).toBe(out[i]);
  });

  it("rings", () => {
    const out = run({ ring: 50, ringMix: 1 }, sine(500, 1));
    // A ring moves the tone to its sum and difference.
    expect([450, 550]).toContain(pitchOf(out, 420, 580));
  });

  it("glitches: stutters, drops and bends, the same for the same seed", () => {
    const x = sine(250, 2);
    const a = run({ glitch: 1 }, x, 3), b = run({ glitch: 1 }, x, 3);
    expect(a).toEqual(b);
    let changed = 0;
    for (let i = 0; i < x.length; i++) if (Math.abs(a[i]! - x[i]!) > 1e-3) changed++;
    expect(changed).toBeGreaterThan(RATE * 0.1);
    expect(changed).toBeLessThan(x.length * 0.9);
  });

  it("stays in bounds in every tone", () => {
    for (const shape of Object.values(TONES)) {
      const out = run(shape, sine(180, 0.5));
      expect(out.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
    }
  });

  it("builds a worklet that stands alone", () => {
    let Processor: (new () => { process(i: Float32Array[][], o: Float32Array[][], p: Record<string, Float32Array>): boolean }) | null = null;
    class Base {}
    new Function("registerProcessor", "AudioWorkletProcessor", "sampleRate", toneWorkletSource())((_: string, c: typeof Processor) => { Processor = c; }, Base, RATE);
    const proc = new Processor!();
    const input = sine(200, 0.01).subarray(0, 128), out = [new Float32Array(128), new Float32Array(128)];
    const p = Object.fromEntries(Object.entries({ ...NEUTRAL, bits: 2 }).map(([k, v]) => [k, Float32Array.of(v)]));
    expect(proc.process([[input]], [out], p)).toBe(true);
    expect(new Set(out[0]).size).toBeLessThanOrEqual(3);
    expect(out[1]).toEqual(out[0]);
  });
});
