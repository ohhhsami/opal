// The numbers the world is drawn and flown by (plan/35-world.md). Distances are world units: a person is about 12 tall.

export const STYLE = {
  background: "#fbfcff", fog: "#f4fbff", ground: "#ffffff", groundGlow: "#fff3be", line: "#c9dcff",
  ink: "#1f2f68", muted: "#7282b9", outline: "#33407a", white: "#ffffff", trailOutline: "#c9dcff",
  accents: ["#ff4fa8", "#2dd8ff", "#ffd84d", "#7ce85b", "#ff9548", "#7ed7ff"],
} as const;

/** The same hash the worker lays the world out with, so a colour belongs to an id for good. */
export function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}
export const accent = (seed: string, offset = 0): string => STYLE.accents[(hash(seed) + offset) % STYLE.accents.length]!;
export const accents = (seed: string): { primary: string; secondary: string; tertiary: string } => ({ primary: accent(seed, 0), secondary: accent(seed, 2), tertiary: accent(seed, 4) });

export const CAMERA = { fov: 58, near: 0.1, far: 2400, minY: 12, maxY: 360, pitchMin: -1.1, pitchMax: 1.1, speed: 48, lift: 34, wheel: 0.045, dragYaw: 0.0045, dragPitch: 0.0036 } as const;
export const VIEW = { lookHeight: 7.6, minRadius: 16, maxRadius: 110, radius: 28 } as const;
export const SPRINT = { most: 5, rampSeconds: 10, decaySeconds: 10 } as const;
/** Under the first tilt, forward stays on the ground plane. Past the second it is the way you look. */
export const TILT = { flat: 0.34, free: 0.84 } as const;

/** How far off the plain stand-ins for far things take over, from the fog distances. */
export const FAR = {
  billboard: 420,
  tag: 166, tagHysteresis: 0.1311,
  person: 453, personHysteresis: 0.08,
  branch: 158,
  /** A card is drawn within this of the view; further off it is a soft dot. */
  card: 525,
} as const;

/** What floats above a head, and where. */
export const OVERHEAD = {
  nameY: 13.8,
  bubble: { width: 18, height: 12, y: 15.2 },
  screen: { width: 12.42, liveY: 15.6, restY: 14.4 },
  av: { width: 7.452, x: -14.94, z: 2.95 },
  voice: { width: 4.72, x: -12.67, z: 1.8 },
  game: { width: 9.44, x: 19.13, z: -4.15, y: -1.35 },
} as const;

export const PERSON = { me: 0.92, other: 0.72, carrier: 0.82, ease: 7.5, bob: 1.2, puffEvery: 2.2 } as const;

export const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** How far to go this frame towards something, at a rate per second. */
export const ease = (dt: number, rate: number): number => 1 - Math.exp(-dt * rate);
export function normalizeAngle(a: number): number {
  let x = a % (Math.PI * 2);
  if (x > Math.PI) x -= Math.PI * 2;
  if (x < -Math.PI) x += Math.PI * 2;
  return x;
}
export const turnTo = (from: number, to: number): number => normalizeAngle(to - from);
