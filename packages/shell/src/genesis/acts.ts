// What Opal acts out when something is connected (plan/48-onboarding.md): a clock whose hands go round, chat
// bubbles joined to a computer, apps joined to a computer, a card paying into a bag. Each is Opal's own substance
// pulled into pieces and let go again: it begins as the ball and ends as the ball. This file is only where the
// pieces are at each moment; shapes.ts draws them.

export type Act = "clock" | "chat" | "apps" | "buy";
/** One piece: a box with round corners, turned, of which only `band` deep from its outline is kept. A ball is a box of no size. */
export type Part = { x: number; y: number; hx: number; hy: number; turn: number; round: number; band: number };
/** Every piece at one moment: what there is, what is cut out of it, how far pieces reach to join, and how far from the ball it is. */
export type Pose = { add: Part[]; cut: Part[]; goo: number; formed: number };

/** How many pieces a pose may have, and how many cut out. */
export const ADDS = 16, CUTS = 8;
/** How long each lasts, in seconds, and how long before its end it is on its way back to the ball. */
export const LENGTH: Record<Act, number> = { clock: 5.8, chat: 5.8, apps: 5.8, buy: 5.6 };
export const LEAVING = 1;
const ARRIVING = 1.1;

const SOLID = 9;
const TAU = Math.PI * 2;
export const OFF: Part = { x: 0, y: 0, hx: 0, hy: 0, turn: 0, round: -SOLID, band: SOLID };
const ORB: Part = { x: 0, y: 0, hx: 0, hy: 0, turn: 0, round: 1, band: SOLID };

const clamp = (x: number): number => Math.min(1, Math.max(0, x));
const ease = (x: number): number => { const k = clamp(x); return k * k * (3 - 2 * k); };
const span = (x: number, a: number, b: number): number => clamp((x - a) / (b - a));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const ball = (x: number, y: number, round: number): Part => ({ ...ORB, x, y, round });
const ring = (x: number, y: number, round: number, band: number): Part => ({ ...ORB, x, y, round, band });
const box = (x: number, y: number, hx: number, hy: number, round: number, turn = 0): Part => ({ x, y, hx, hy, turn, round, band: SOLID });
const rod = (ax: number, ay: number, bx: number, by: number, round: number): Part => ({ x: (ax + bx) / 2, y: (ay + by) / 2, hx: Math.hypot(bx - ax, by - ay) / 2, hy: 0, turn: Math.atan2(by - ay, bx - ax), round, band: SOLID });
const lift = (p: Part, dy: number): Part => ({ ...p, y: p.y + dy });
/** A piece budding: nothing at `from`, itself at its own place. */
const grown = (p: Part, k: number, fx = p.x, fy = p.y): Part => k <= 0 ? OFF
  : { ...p, x: lerp(fx, p.x, k), y: lerp(fy, p.y, k), hx: p.hx * k, hy: p.hy * k, round: p.round * k, band: p.band >= SOLID ? SOLID : p.band * k };
const blend = (a: Part, b: Part, k: number): Part => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), hx: lerp(a.hx, b.hx, k), hy: lerp(a.hy, b.hy, k), turn: lerp(a.turn, b.turn, k), round: lerp(a.round, b.round, k), band: lerp(a.band, b.band, k) });
/** 0 the ball, 1 the shape: up as it begins, down as it ends, the same way back as out. */
const tide = (time: number, length: number): number => Math.min(span(time, 0, ARRIVING), 1 - span(time, length - LEAVING, length));
// The glass goes flat before the pieces take their shapes, so no shape is seen with a ball's deep edge.
const made = (add: Part[], cut: Part[], m: number): Pose => ({ add, cut, goo: lerp(0.1, 0.034, ease(m)), formed: ease(span(m, 0, 0.5)) });

/** A drop sent every so often while the shape holds: how far along it is, 0 to 1, or -1 when there is none. */
function sent(time: number, length: number, nth: number, every = 1, takes = 0.72): number {
  const first = ARRIVING + 0.5 + nth * 0.3, last = length - LEAVING - 0.1;
  if (time < first) return -1;
  const since = (time - first) % every, began = time - since;
  return since < takes && began + takes <= last ? since / takes : -1;
}
/** How hard a drop lands, 0 to 1, in the last of its way. */
const lands = (along: number): number => (along < 0 ? 0 : Math.sin(Math.PI * span(along, 0.78, 1)));
const drop = (x: number, y: number, along: number, round: number): Part => (along <= 0 || along >= 1 ? OFF : ball(x, y, round * Math.sqrt(Math.sin(Math.PI * along))));

function clock(time: number): Pose {
  const m = tide(time, LENGTH.clock);
  // Two turns of the short hand are a day and a night.
  const gone = ease(span(time, ARRIVING * 0.8, LENGTH.clock - LEAVING * 0.8));
  const hand = (length: number, wide: number, turns: number): Part => {
    const g = ease(span(m, 0.45, 1)), a = Math.PI / 2 - turns * TAU * gone;
    return g <= 0 ? OFF : rod(0, 0, Math.cos(a) * length * g, Math.sin(a) * length * g, wide * Math.min(1, g * 2));
  };
  const add = [blend({ ...ORB, band: 1 }, ring(0, 0, 1.06, 0.06), ease(span(m, 0, 0.85))), grown(ball(0, 0, 0.1), ease(span(m, 0.4, 0.8))), hand(0.46, 0.06, 2), hand(0.7, 0.042, 5)];
  for (let i = 0; i < 12; i++) {
    const a = Math.PI / 2 - (i * TAU) / 12;
    add.push(grown(ball(Math.cos(a) * 0.8, Math.sin(a) * 0.8, i % 3 === 0 ? 0.062 : 0.034), ease(span(m, 0.3 + i * 0.025, 0.7 + i * 0.025)), 0, 0));
  }
  return made(add, [], m);
}

const SCREEN = box(0, -0.38, 0.42, 0.25, 0.09), TOP = -0.04;
/** The owner's computer, which the ball becomes: a screen, and a base wider than it. `swell` is something arriving. */
const computer = (m: number, swell: number): Part[] => [
  blend(ORB, { ...SCREEN, round: SCREEN.round + swell * 0.03 }, ease(span(m, 0, 0.85))),
  grown(rod(-0.6, -0.82, 0.6, -0.82, 0.065), ease(span(m, 0.35, 0.9)), 0, -0.5),
];
type Spot = readonly [number, number];
/** A line from a thing to the computer, growing from the thing, and a drop going along it, to the computer or from it. */
function wire(from: Spot, to: Spot, m: number, along: number, back = false): Part[] {
  const k = ease(span(m, 0.7, 1)), f = back ? 1 - along : along;
  return [k <= 0 ? OFF : rod(from[0], from[1], lerp(from[0], to[0], k), lerp(from[1], to[1], k), 0.02), drop(lerp(from[0], to[0], f), lerp(from[1], to[1], f), along, 0.064)];
}

function chat(time: number): Pose {
  const m = tide(time, LENGTH.chat), f = ease(m);
  // Each bubble: where, how wide and tall, where its tail hangs from its middle, where its line leaves it and lands.
  const bubbles = [
    { x: -0.95, y: 0.5, hx: 0.2, hy: 0.1, tail: -0.2, from: [-0.72, 0.3], to: [-0.4, TOP] },
    { x: 0, y: 0.9, hx: 0.24, hy: 0.1, tail: 0.2, from: [0, 0.6], to: [0, TOP] },
    { x: 0.95, y: 0.5, hx: 0.17, hy: 0.11, tail: 0.17, from: [0.72, 0.3], to: [0.4, TOP] },
  ] as const;
  const add: Part[] = [], cut: Part[] = [];
  let swell = 0;
  bubbles.forEach((b, i) => {
    const k = ease(span(m, 0.15 + i * 0.1, 0.75 + i * 0.1)), bob = Math.sin(time * 2.2 + i * 2) * 0.025 * f, along = sent(time, LENGTH.chat, i);
    swell += lands(along);
    add.push(grown(box(b.x, b.y + bob, b.hx, b.hy, 0.14), k, 0, 0), grown(rod(b.x + b.tail, b.y - 0.2 + bob, b.x + b.tail * 1.4, b.y - 0.34 + bob, 0.04), k, 0, 0), ...wire(b.from, b.to, m, along));
    const c = ease(span(m, 0.75, 1));
    // What is said in each: dots, two lines, one line.
    const said = i === 0 ? [-0.13, 0, 0.13].map((dx) => ball(b.x + dx, b.y, 0.036))
      : i === 1 ? [rod(-0.17, b.y + 0.05, 0.17, b.y + 0.05, 0.024), rod(-0.17, b.y - 0.06, 0.05, b.y - 0.06, 0.024)]
      : [rod(b.x - 0.12, b.y, b.x + 0.12, b.y, 0.026)];
    cut.push(...said.map((p) => grown(lift(p, bob), c)));
  });
  return made([...computer(m, swell), ...add], cut, m);
}

function apps(time: number): Pose {
  const m = tide(time, LENGTH.apps), c = ease(span(m, 0.75, 1));
  // Notes, mail, a calendar, a camera: each a tile, with its sign cut out of it.
  const tiles = [
    { x: -1.05, y: 0.3, hx: 0.13, hy: 0.13, round: 0.1, from: [-0.85, 0.12], to: [-0.52, -0.16], sign: [rod(-1.16, 0.36, -0.94, 0.36, 0.022), rod(-1.16, 0.25, -1.02, 0.25, 0.022)] },
    { x: -0.4, y: 0.88, hx: 0.2, hy: 0.11, round: 0.08, from: [-0.34, 0.62], to: [-0.22, TOP], sign: [rod(-0.58, 0.97, -0.4, 0.84, 0.02), rod(-0.4, 0.84, -0.22, 0.97, 0.02)] },
    { x: 0.4, y: 0.88, hx: 0.13, hy: 0.13, round: 0.1, from: [0.34, 0.6], to: [0.22, TOP], sign: [rod(0.29, 0.98, 0.51, 0.98, 0.022), ball(0.46, 0.83, 0.045)] },
    { x: 1.05, y: 0.3, hx: 0.13, hy: 0.13, round: 0.1, from: [0.85, 0.12], to: [0.52, -0.16], sign: [ring(1.05, 0.3, 0.1, 0.02)] },
  ] as const;
  const add: Part[] = [], cut: Part[] = [];
  let swell = 0;
  tiles.forEach((t, i) => {
    // Opal reads them and acts there: every other drop goes out.
    const back = i % 2 === 1, along = sent(time, LENGTH.apps, i, 1.2);
    swell += back ? 0 : lands(along);
    const k = ease(span(m, 0.15 + i * 0.08, 0.7 + i * 0.08)), pop = back ? lands(along) * 0.025 : 0;
    add.push(grown(box(t.x, t.y, t.hx + pop, t.hy + pop, t.round), k, 0, 0), ...wire(t.from, t.to, m, along, back));
    cut.push(...t.sign.map((p) => grown(p, c)));
  });
  return made([...computer(m, swell), ...add], cut, m);
}

function buy(time: number): Pose {
  const m = tide(time, LENGTH.buy), c = ease(span(m, 0.75, 1));
  const card = { x: -0.6, y: 0.05, turn: -0.12 };
  const on = (lx: number, ly: number): Spot => [card.x + lx * Math.cos(card.turn) - ly * Math.sin(card.turn), card.y + lx * Math.sin(card.turn) + ly * Math.cos(card.turn)];
  const add: Part[] = [], cut: Part[] = [];
  // The card pays by itself: coins go over to the bag, one after another.
  let pop = 0;
  for (let i = 0; i < 3; i++) {
    const along = sent(time, LENGTH.buy, i, 0.9, 0.75);
    pop += lands(along);
    add.push(drop(lerp(-0.3, 0.72, along), lerp(0.2, 0.05, along) + 0.5 * 4 * along * (1 - along), along, 0.1));
  }
  const size = 1 + pop * 0.07;
  add.unshift(
    blend(ORB, box(card.x, card.y, 0.4, 0.22, 0.09, card.turn), ease(span(m, 0, 0.85))),
    grown(box(0.72, -0.24, 0.27 * size, 0.3 * size, 0.08), ease(span(m, 0.3, 0.9)), 0.3, 0),
    grown(ring(0.72, 0.18, 0.18, 0.03), ease(span(m, 0.5, 1)), 0.5, 0),
  );
  // On the card, a chip and a line. On the bag, a tick once the first coin is in.
  const chip = on(-0.24, 0.06), a = on(-0.28, -0.12), b = on(0.1, -0.12);
  const paid = c * ease(span(time, ARRIVING + 1.15, ARRIVING + 1.5));
  cut.push(grown(box(chip[0], chip[1], 0.045, 0.035, 0.03, card.turn), c), grown(rod(a[0], a[1], b[0], b[1], 0.022), c),
    grown(rod(0.59, -0.26, 0.69, -0.36, 0.034), paid, 0.69, -0.36), grown(rod(0.69, -0.36, 0.87, -0.14, 0.034), paid, 0.69, -0.36));
  return made(add, cut, m);
}

const ACTS: Record<Act, (time: number) => Pose> = { clock, chat, apps, buy };
/** Where every piece of an act is, `time` seconds in. */
export const pose = (act: Act, time: number): Pose => ACTS[act](time);
