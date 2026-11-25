// How the cursor moves. It is a point that travels, and a set of balls that follow it on springs. Each ball
// is pulled toward its place in the current shape, a little late and a little loose, so the whole thing
// behaves like liquid: it stretches when it travels, and pours from one shape into the next.
import { BALLS, sample, type Shape } from "./shapes.ts";

/** `dot` is set when the place is a small picture of a screen: the cursor works there as a dot. */
export type Rect = { x: number; y: number; w: number; h: number; dot?: boolean };
export type Sim = {
  /** Ball positions, velocities and radii, in screen pixels. */
  x: Float32Array; y: Float32Array; vx: Float32Array; vy: Float32Array; r: Float32Array;
  /** The cursor itself. */
  cx: number; cy: number; cvx: number; cvy: number;
  scale: number; rad: number;
  /** How much it is a creature (1, at rest) or loose liquid at work (0). */
  pet: number;
  /** Where in its goal it is heading, and when it picks somewhere new. */
  tx: number; ty: number; next: number; goalKey: string;
  seed: number; t: number;
};

const target = new Float32Array(BALLS * 2);
const bodied = new Float32Array(BALLS * 3);
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

export function createSim(x: number, y: number, seed = 1): Sim {
  const s: Sim = {
    x: new Float32Array(BALLS).fill(x), y: new Float32Array(BALLS).fill(y), vx: new Float32Array(BALLS), vy: new Float32Array(BALLS), r: new Float32Array(BALLS).fill(5),
    cx: x, cy: y, cvx: 0, cvy: 0, scale: 15, rad: 6, pet: 0, tx: x, ty: y, next: 0, goalKey: "", seed, t: seed * 10,
  };
  for (let i = 0; i < BALLS; i++) { s.x[i] = x + (hash(i + seed) - 0.5) * 8; s.y[i] = y + (hash(i * 3 + seed) - 0.5) * 8; }
  return s;
}

/**
 * Advances the cursor by `dt` seconds. With a goal it works its way around inside that rectangle, like a
 * pointer moving over what is being changed. Without one it goes home.
 */
export function step(s: Sim, dt: number, shape: Shape, goal: Rect | null, home: { x: number; y: number }, still = false): void {
  dt = Math.min(dt, 1 / 24);
  s.t += dt;
  if (goal) {
    const key = `${Math.round(goal.x / 24)}:${Math.round(goal.y / 24)}:${Math.round(goal.w / 24)}:${Math.round(goal.h / 24)}`;
    if (key !== s.goalKey || s.t >= s.next) {
      s.goalKey = key;
      const n = Math.floor(s.t * 7) + s.seed * 13;
      // Stay inside the thing, clear of its edges, and never far below its top: that is where the eye is.
      const padX = Math.min(40, goal.w * 0.2), padY = Math.min(30, goal.h * 0.2);
      s.tx = goal.x + padX + hash(n) * Math.max(0, goal.w - padX * 2);
      s.ty = goal.y + padY + hash(n + 5) * Math.max(0, Math.min(goal.h, 320) - padY * 2);
      s.next = s.t + 1.1 + hash(n + 9) * 1.6;
    }
  } else {
    s.goalKey = "";
    s.tx = home.x;
    s.ty = home.y;
  }

  // The cursor: a soft spring, so it eases out and settles with the smallest overshoot.
  const K = 30, C = 2 * Math.sqrt(K) * 0.84;
  for (let i = 0; i < 2; i++) {
    const h = dt / 2;
    s.cvx += ((s.tx - s.cx) * K - s.cvx * C) * h;
    s.cvy += ((s.ty - s.cy) * K - s.cvy * C) * h;
    s.cx += s.cvx * h;
    s.cy += s.cvy * h;
  }

  const ease = 1 - Math.exp(-dt * 7);
  s.scale += (shape.scale - s.scale) * ease;
  s.rad += (shape.r - s.rad) * ease;
  // A creature comes together quickly and lets go a little slower, so it breaks up rather than vanishing.
  s.pet += ((shape.body ? 1 : 0) - s.pet) * (1 - Math.exp(-dt * (shape.body ? 6 : 9)));
  if (shape.body) {
    shape.body(still ? 0 : s.t, bodied);
    for (let i = 0; i < BALLS; i++) { target[i * 2] = bodied[i * 3]!; target[i * 2 + 1] = bodied[i * 3 + 1]!; }
  } else sample(shape.strokes(s.t), BALLS, target);
  const wobble = still ? 0 : shape.body ? 0.25 : shape.r > 6 ? 2.2 : 0.7;
  for (let i = 0; i < BALLS; i++) {
    const gx = s.cx + target[i * 2]! * s.scale + Math.sin(s.t * 1.7 + i * 2.4 + s.seed) * wobble;
    const gy = s.cy + target[i * 2 + 1]! * s.scale + Math.cos(s.t * 1.3 + i * 1.9 + s.seed) * wobble;
    // Every ball has its own stiffness, so they do not arrive together.
    const k = 240 + 360 * hash(i + 3), c = 2 * Math.sqrt(k) * 0.66;
    for (let j = 0; j < 2; j++) {
      const h = dt / 2;
      s.vx[i]! += ((gx - s.x[i]!) * k - s.vx[i]! * c) * h;
      s.vy[i]! += ((gy - s.y[i]!) * k - s.vy[i]! * c) * h;
      s.x[i]! += s.vx[i]! * h;
      s.y[i]! += s.vy[i]! * h;
    }
    const want = shape.body ? bodied[i * 3 + 2]! * shape.scale : s.rad * (0.86 + 0.28 * hash(i + 11));
    s.r[i]! += (want - s.r[i]!) * (1 - Math.exp(-dt * 10));
  }
}

/** The middle of the balls: where to put the small canvas that draws them. */
export function centre(s: Sim): { x: number; y: number } {
  let x = 0, y = 0;
  for (let i = 0; i < BALLS; i++) { x += s.x[i]!; y += s.y[i]!; }
  return { x: x / BALLS, y: y / BALLS };
}
