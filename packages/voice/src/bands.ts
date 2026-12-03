// How loud a voice is in each of a few bands of pitch, 0 to 1, low to high: what moves with the voice draws its
// waves from these. Read from an AnalyserNode, or worked out from a frame of raw samples the same way, so both
// come out on one scale.

/** How many bands, and the pitches they run between, spaced evenly to the ear. */
export const BANDS = 8;
const LOW = 90;
const HIGH = 5000;
/** The loudness, in dB of the analyser's own measure, that reads 0 and 1. */
const QUIET = -88;
const FULL = -32;

const edges = Array.from({ length: BANDS + 1 }, (_, i) => LOW * (HIGH / LOW) ** (i / BANDS));
const unit = (db: number) => Math.max(0, Math.min(1, (db - QUIET) / (FULL - QUIET)));

/** Sets an analyser up to be read by `bandsOf`: fine enough to tell the low bands apart, and a little smoothed. */
export function tuneAnalyser(analyser: AnalyserNode): void {
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.55;
  analyser.minDecibels = -100;
  analyser.maxDecibels = -20;
}

/** Fills `into` (BANDS long) from the analyser: in each band, its loudest bin. `scratch` is frequencyBinCount long. */
export function bandsOf(analyser: AnalyserNode, rate: number, into: Float32Array, scratch: Float32Array<ArrayBuffer>): void {
  analyser.getFloatFrequencyData(scratch);
  const hz = rate / analyser.fftSize;
  for (let b = 0; b < BANDS; b++) {
    const from = Math.max(1, Math.floor(edges[b]! / hz)), to = Math.max(from + 1, Math.ceil(edges[b + 1]! / hz));
    let top = -Infinity;
    for (let i = from; i < to && i < scratch.length; i++) top = Math.max(top, scratch[i]!);
    into[b] = unit(top);
  }
}

const windows = new Map<number, Float32Array>();
/** The Blackman window the analyser uses, so a frame read here is on the analyser's scale. */
function blackman(n: number): Float32Array {
  let w = windows.get(n);
  if (w) return w;
  w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / n) + 0.08 * Math.cos((4 * Math.PI * i) / n);
  windows.set(n, w);
  return w;
}

const scratch = new Map<number, { re: Float32Array; im: Float32Array; db: Float32Array }>();

/** Fills `into` (BANDS long) from a frame of samples taken at `rate`, as `bandsOf` reads an analyser (with no smoothing). */
export function bandsOfFrame(frame: Float32Array, rate: number, into: Float32Array): void {
  let n = 1;
  while (n * 2 <= frame.length) n *= 2;
  let s = scratch.get(n);
  if (!s) { s = { re: new Float32Array(n), im: new Float32Array(n), db: new Float32Array(n / 2) }; scratch.set(n, s); }
  const { re, im, db } = s, w = blackman(n), from = frame.length - n;
  for (let i = 0; i < n; i++) { re[i] = frame[from + i]! * w[i]!; im[i] = 0; }
  fft(re, im);
  for (let k = 0; k < n / 2; k++) db[k] = 20 * Math.log10(Math.max(Math.hypot(re[k]!, im[k]!) / n, 1e-10));
  const hz = rate / n;
  for (let b = 0; b < BANDS; b++) {
    const lo = Math.max(1, Math.floor(edges[b]! / hz)), hi = Math.max(lo + 1, Math.ceil(edges[b + 1]! / hz));
    let top = -Infinity;
    for (let k = lo; k < hi && k < db.length; k++) top = Math.max(top, db[k]!);
    into[b] = unit(top);
  }
}

/** In place, radix 2: the length is a power of two. */
function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
  }
  for (let len = 2; len <= n; len *= 2) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2;
        const tr = re[q]! * cr - im[q]! * ci, ti = re[q]! * ci + im[q]! * cr;
        re[q] = re[p]! - tr; im[q] = im[p]! - ti; re[p] += tr; im[p] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}
