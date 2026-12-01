// The sound work of a voice tone, one sample at a time: glitches, pitch, fewer bits, fewer samples, a ring.
// It runs inside an AudioWorklet, so the class must stand alone: it is sent there as its own source text.
// Nothing in it may name anything outside it.

export type ToneParams = {
  /** 1 leaves the pitch. 1.5 is a fifth up, 0.7 about six semitones down. Formants move with it. */
  ratio: number;
  /** Bits kept, 0 for all. */
  bits: number;
  /** Each kept sample is held this many samples: the sample rate divided. */
  hold: number;
  /** Ring modulation: the carrier in hertz, and how much of it. */
  ring: number;
  ringMix: number;
  /** 0 to 1: how often the voice stutters, drops out or bends. */
  glitch: number;
  /** A lilt: the pitch rising and falling this many semitones, about five times a second. */
  wobble: number;
};

export class ToneDsp {
  rate: number;
  seed: number;
  /** The pitch shifter: two taps on a delay line, sliding, each faded in and out so they sum to one. */
  line = new Float32Array(16384);
  w = 0;
  phase = 0;
  window: number;
  held = 0;
  holdLeft = 0;
  ringPhase = 0;
  wobblePhase = 0;
  /** What came in, kept for a stutter to loop. */
  hist = new Float32Array(32768);
  hw = 0;
  loop = new Float32Array(32768);
  loopLen = 0;
  loopAt = 0;
  /** 0 nothing, 1 stutter, 2 drop, 3 bend. */
  mode = 0;
  left = 0;
  bend = 1;

  constructor(rate: number, seed = 1) {
    this.rate = rate;
    this.seed = seed >>> 0 || 1;
    this.window = Math.round(rate * 0.045);
  }

  random(): number {
    let t = (this.seed = (this.seed + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  glitchStart(): void {
    const r = this.random(), rate = this.rate;
    if (r < 0.5) {
      const len = Math.min(this.loop.length, Math.max(64, Math.round(rate * (0.04 + 0.08 * this.random()))));
      const n = this.hist.length;
      for (let i = 0; i < len; i++) this.loop[i] = this.hist[(this.hw - len + i + n) % n]!;
      this.loopLen = len;
      this.loopAt = 0;
      this.mode = 1;
      this.left = len * (2 + Math.floor(this.random() * 3));
    } else if (r < 0.75) {
      this.mode = 2;
      this.left = Math.round(rate * (0.03 + 0.05 * this.random()));
    } else {
      this.mode = 3;
      this.left = Math.round(rate * (0.08 + 0.12 * this.random()));
      this.bend = this.random() < 0.5 ? 0.72 : 1.4;
    }
  }

  process(input: Float32Array, output: Float32Array, p: ToneParams): void {
    const line = this.line, size = line.length, hist = this.hist, hn = hist.length, W = this.window;
    const crush = p.bits > 0 ? Math.pow(2, Math.max(1, p.bits) - 1) : 0;
    const hold = Math.max(1, Math.round(p.hold));
    const chance = (p.glitch * 3) / this.rate;
    const step = p.ring / this.rate;
    const lilt = 5.5 / this.rate;
    for (let i = 0; i < output.length; i++) {
      let x = i < input.length ? input[i]! : 0;
      hist[this.hw] = x;
      this.hw = (this.hw + 1) % hn;

      let ratio = p.ratio;
      if (p.wobble > 0) {
        ratio *= Math.pow(2, (p.wobble * Math.sin(2 * Math.PI * this.wobblePhase)) / 12);
        this.wobblePhase = (this.wobblePhase + lilt) % 1;
      }
      if (this.mode === 0 && chance > 0 && this.random() < chance) this.glitchStart();
      if (this.mode !== 0) {
        if (this.mode === 1) { x = this.loop[this.loopAt]!; this.loopAt = (this.loopAt + 1) % this.loopLen; }
        else if (this.mode === 2) x = 0;
        else ratio *= this.bend;
        if (--this.left <= 0) this.mode = 0;
      }

      line[this.w] = x;
      if (ratio !== 1) {
        this.phase += (1 - ratio) / W;
        this.phase -= Math.floor(this.phase);
        let y = 0;
        for (let k = 0; k < 2; k++) {
          const ph = k === 0 ? this.phase : (this.phase + 0.5) % 1;
          const at = this.w - 1 - ph * W;
          const base = Math.floor(at), frac = at - base;
          const a = line[(base + size) % size]!, b = line[(base + 1 + size) % size]!;
          const s = Math.sin(Math.PI * ph);
          y += (a + (b - a) * frac) * s * s;
        }
        x = y;
      }
      this.w = (this.w + 1) % size;

      if (hold > 1) {
        if (this.holdLeft <= 0) { this.held = x; this.holdLeft = hold; }
        this.holdLeft--;
        x = this.held;
      }
      if (crush) x = Math.round(x * crush) / crush;
      if (p.ringMix > 0) {
        const m = Math.sin(2 * Math.PI * this.ringPhase);
        this.ringPhase = (this.ringPhase + step) % 1;
        x = x * (1 - p.ringMix) + x * m * p.ringMix;
      }
      output[i] = x;
    }
  }
}
