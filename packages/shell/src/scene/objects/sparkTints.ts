// The colours of the bits that come off a hatchling's work: its own colour and the egg's accent, kept vivid.
// Deep enough to read on the white room, light enough to glow on the night's ink, and never grey. Plain numbers.

const FALLBACK = ["#ff7a2f", "#21c26b", "#f2489b", "#8c5cf5", "#f7b52c", "#14b8b0", "#f0464f", "#4d6bfa"];

/** A written colour as hue, saturation and lightness, each 0 to 1, or null when it is not `#rgb` or `#rrggbb`. */
export function hsl(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const s = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join("") : m[1]!;
  const r = parseInt(s.slice(0, 2), 16) / 255, g = parseInt(s.slice(2, 4), 16) / 255, b = parseInt(s.slice(4, 6), 16) / 255;
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
  const l = (hi + lo) / 2;
  if (hi === lo) return [0, 0, l];
  const d = hi - lo;
  const h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, d / (1 - Math.abs(2 * l - 1)), l];
}

const channel = (h: number, s: number, l: number, n: number): number => {
  const k = (n + h * 12) % 12;
  return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
};
const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** How bright a colour is to the eye, 0 to 1, from its red, green and blue as light. */
export const brightness = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * A hue as a colour for bits, written at `at` in `out` as red, green and blue in light, which is what the
 * renderer takes. Full colour always. By day it is no brighter than reads on white, and a yellow is taken to
 * amber, which still does; by night no dimmer than glows on ink.
 */
export function vivid(hue: number, dark: boolean, out: number[], at = 0): number[] {
  let h = ((hue % 1) + 1) % 1;
  if (!dark && h > 0.11 && h < 0.2) h = 0.11;
  let l = dark ? 0.6 : 0.52;
  for (let k = 0; k < 16; k++) {
    out[at] = linear(channel(h, 1, l, 0));
    out[at + 1] = linear(channel(h, 1, l, 8));
    out[at + 2] = linear(channel(h, 1, l, 4));
    const y = brightness(out[at]!, out[at + 1]!, out[at + 2]!);
    if (dark ? y >= 0.3 || l >= 0.8 : y <= 0.38 || l <= 0.3) break;
    l += dark ? 0.02 : -0.02;
  }
  return out;
}

/** The colour a body mostly is, of those it is made of, when any of them is a colour: the fullest, the first parts counting most. */
export function ownColour(colours: readonly string[]): string | null {
  let best: string | null = null;
  let most = 0;
  colours.forEach((c, i) => {
    const v = hsl(c);
    if (!v || v[1] < 0.25 || v[2] < 0.12 || v[2] > 0.92) return;
    const score = (v[1] * (1 - Math.abs(v[2] - 0.55))) / (1 + i * 0.2);
    if (score > most) [most, best] = [score, c];
  });
  return best;
}

/**
 * The three colours one hatchling's bits take: its own, the egg's accent, and the accent's opposite across the
 * wheel, so some always stand out from what the accent has coloured in the room. One with no colour of its own
 * takes the accent's; with a colourless accent too, a colour that follows from `seed`.
 */
export function tintsFor(own: string | null, accent: string, dark: boolean, seed: number): number[] {
  const hue = (c: string | null): number | null => {
    const v = c ? hsl(c) : null;
    return v && v[1] >= 0.2 ? v[0] : null;
  };
  const spare = hsl(FALLBACK[Math.abs(seed) % FALLBACK.length]!)![0];
  const a = hue(own), b = hue(accent);
  const out = new Array<number>(9).fill(0);
  vivid(a ?? b ?? spare, dark, out, 0);
  vivid(b ?? a ?? spare, dark, out, 3);
  vivid((b ?? a ?? spare) + 0.45, dark, out, 6);
  return out;
}
