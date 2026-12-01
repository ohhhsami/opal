// The numbers the world is drawn and flown by (plan/35-world.md). Distances are world units: a person, one of Egg's
// creatures, is about 10 tall.

/** White first. Colour is Egg's lacquer palette (the room's tile colours), text is the room's ink. No grey. */
export const STYLE = {
  background: "#ffffff", fog: "#fbfaff", ground: "#ffffff", line: "#d9d6ff",
  ink: "#1f2f68", muted: "#7282b9", outline: "#33407a", white: "#ffffff", trailOutline: "#d9d6ff",
  accents: ["#f2489b", "#14b8b0", "#f7b52c", "#4d6bfa", "#ff7a2f", "#21c26b", "#8c5cf5", "#f0464f"],
} as const;

/** The same hash the worker lays the world out with, so a colour belongs to an id for good. */
export function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}
export const accent = (seed: string, offset = 0): string => STYLE.accents[(hash(seed) + offset) % STYLE.accents.length]!;
export const accents = (seed: string): { primary: string; secondary: string; tertiary: string } => ({ primary: accent(seed, 0), secondary: accent(seed, 2), tertiary: accent(seed, 4) });

export const CAMERA = { fov: 44, near: 0.5, far: 2400, minY: 0, maxY: 360, pitchMin: -1.1, pitchMax: 1.1, speed: 48, lift: 34, wheel: 0.045, dragYaw: 0.0045, dragPitch: 0.0036 } as const;
/** The view circles a point this far above the person's feet: over their head, so they sit low in the picture and the world is seen past them. */
export const VIEW = { lookHeight: 15, minRadius: 20, maxRadius: 150, radius: 52 } as const;
export const SPRINT = { most: 5, rampSeconds: 10, decaySeconds: 10 } as const;
/** Under the first tilt, forward stays on the ground plane. Past the second it is the way you look. */
export const TILT = { flat: 0.34, free: 0.84 } as const;

/** How far off the plain stand-ins for far things take over, from the fog distances. */
export const FAR = {
  billboard: 420,
  tag: 166, tagHysteresis: 0.1311,
  person: 520, personHysteresis: 0.08,
  branch: 158,
  /** A card is drawn within this of the view; further off it is a soft dot. */
  card: 525,
} as const;

/** What floats above a head, and where: heights are above the feet of a creature on the wing. */
export const OVERHEAD = {
  nameY: 15.4,
  bubble: { width: 18, height: 12, y: 17.6 },
  screen: { width: 12.42, liveY: 19.4, restY: 18.2 },
  av: { width: 7.452, x: -14.94, z: 2.95 },
  voice: { width: 4.72, x: -12.67, z: 1.8 },
  game: { width: 9.44, x: 19.13, z: -4.15, y: -1.35 },
} as const;

/**
 * How large a creature is drawn: the sculpture is about 0.8 tall, so 12.5 is 10. The page's own person
 * is the largest; the hatchlings of a plaza are smaller, and their ground is laid out at the same scale (`plaza`).
 */
export const PERSON = { me: 12.5, other: 12, carrier: 11.5, visitor: 11, plaza: 11, ease: 7.5, bob: 0.5, puffEvery: 3.2 } as const;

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
