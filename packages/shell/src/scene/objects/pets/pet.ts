import { Group, Mesh } from "three/webgpu";
import type { Species } from "../../../types.ts";
import { GEO } from "../geometry.ts";
import type { Materials } from "../materials.ts";
import { makeFace } from "./face.ts";
import { meet } from "./mesher.ts";
import { sculpt, wing } from "./sculpt.ts";

/** How tall a hatchling stands at each stage. At stage 1 it is still in its shell. */
const HEIGHT = [0, 0.52, 0.68, 0.74, 0.8];
const WINGSPAN = [0, 0, 0, 0.8, 1.1];
const HOVER = [0, 0, 0, 0.26, 0.5];

export type Mood = { busy: boolean; hover: boolean; still: boolean };
export type Pet = { group: Group; tick(t: number, mood: Mood): void };

const shadowed = (m: Mesh): Mesh => {
  m.castShadow = true;
  return m;
};

/**
 * One hatchling, alive: it breathes, blinks, glances about, hops, wags, and smiles when you point at it
 * or when it is at work. `i` is its stage, 1 (in its shell) to 4 (soaring). `phase` keeps a room of them out of step.
 */
export function makePet(species: Species, i: number, mats: Materials, phase = 0): Pet {
  const made = sculpt(species);
  const form = made.form;
  const h = HEIGHT[i]!;
  const group = new Group();
  const float = new Group();
  const body = new Group();
  body.scale.setScalar(h);
  float.add(body);
  group.add(float);

  body.add(shadowed(new Mesh(made.body, mats.clay)));
  const face = makeFace(made, mats);
  body.add(...face.nodes);

  let tail: Group | null = null;
  if (made.tail && form.tail) {
    tail = new Group();
    tail.position.set(...form.tail.pivot);
    tail.add(shadowed(new Mesh(made.tail, mats.clay)));
    body.add(tail);
  }

  // A collar in the egg's colour, fitted to the neck, with a pearl tag.
  const neck = form.neck;
  const side = neck === undefined ? null : meet(made.dist, [1, neck, -0.02], [-1, 0, 0]);
  const front = neck === undefined ? null : meet(made.dist, [0, neck, 1], [0, 0, -1]);
  const back = neck === undefined ? null : meet(made.dist, [0, neck, -1], [0, 0, 1]);
  if (neck !== undefined && side && front && back) {
    const collar = shadowed(new Mesh(GEO.band, mats.tint));
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, neck, (front[2] + back[2]) / 2);
    collar.scale.set(side[0] - 0.005, (front[2] - back[2]) / 2 - 0.005, 0.3);
    const tag = new Mesh(GEO.sphere, mats.shell);
    tag.position.set(0, neck - 0.035, front[2] + 0.03);
    tag.scale.setScalar(0.036);
    body.add(collar, tag);
  }

  const wings: Group[] = [];
  const span = WINGSPAN[i]!;
  if (span > 0) {
    const own = form.wing.color;
    const geometry = wing(own, form.wing.tip);
    for (const s of [1, -1]) {
      const pivot = new Group();
      pivot.position.set(form.wing.at[0] * s, form.wing.at[1], form.wing.at[2]);
      const w = shadowed(new Mesh(geometry, own ? mats.clay : mats.shell));
      w.scale.set(span * s, span, span);
      pivot.add(w);
      body.add(pivot);
      wings.push(pivot);
    }
  }

  let cap: Mesh | null = null;
  if (i === 1) {
    const base = shadowed(new Mesh(GEO.shellBase, mats.shell));
    base.scale.setScalar(0.77);
    group.add(base);
    if (form.cap) {
      cap = shadowed(new Mesh(GEO.shellCap, mats.shell));
      cap.scale.setScalar(0.92);
      cap.position.set(0.05, form.top - 0.16, -0.02);
      cap.rotation.set(-0.15, 0, -0.3);
      body.add(cap);
    }
  }

  let happy = 0;
  let glance = 0;
  let last = -1;

  const tick = (time: number, mood: Mood) => {
    const t = mood.still ? 0 : time + phase;
    const dt = last < 0 || mood.still ? 1 : Math.min(0.1, Math.max(0, time - last));
    last = time;
    const ease = mood.still ? 1 : 1 - Math.exp(-dt * 12);

    // A hop every few seconds: crouch, spring, land soft.
    const every = i === 1 ? 4.2 : 5.6;
    const u = (t % every) / 0.62;
    const hopping = !mood.still && i < 3 && u < 1;
    const air = hopping ? Math.sin(Math.PI * u) : 0;
    const spring = hopping ? Math.sin(Math.PI * 2 * u) : 0;
    const bounce = mood.busy && !mood.still ? Math.abs(Math.sin(t * 5.2)) : 0;
    const pleased = mood.hover || bounce > 0.75 || air > 0.5;
    happy += ((pleased ? 1 : 0) - happy) * ease;

    const breath = mood.still ? 0 : Math.sin(t * 2.3);
    const stretch = 1 + breath * 0.02 + spring * 0.07 + (bounce - 0.5) * 0.05 * (mood.busy ? 1 : 0);
    body.scale.set(h * (2 - stretch) ** 0.5, h * stretch, h * (2 - stretch) ** 0.5);
    // Head tilting from side to side, and a wiggle when you point at it.
    body.rotation.z = mood.still ? 0 : Math.sin(t * 0.65) * 0.05 + (mood.hover ? Math.sin(t * 13) * 0.05 : 0);
    body.rotation.y = mood.still ? 0 : Math.sin(t * 0.4) * 0.14;

    if (i === 1) {
      // Still in its shell: it ducks down to its eyes, then pops back up.
      const duck = mood.still ? 0 : Math.max(0, Math.sin(t * 0.9)) ** 6;
      body.position.y = 0.135 - duck * h * 0.22 + air * 0.05;
      if (cap) cap.rotation.z = -0.3 + Math.sin(t * 2.3) * 0.03 - spring * 0.12;
    } else {
      body.position.y = air * 0.1 + bounce * 0.05;
    }

    // Blinks, sometimes twice.
    const b = t % 3.7;
    const lid = (x: number) => (x > 0 && x < 0.16 ? Math.abs(1 - x / 0.08) : 1);
    const open = mood.still ? 1 : Math.min(lid(b), Math.floor(t / 3.7) % 3 === 0 ? lid(b - 0.3) : 1);
    const looking = mood.still ? 0 : Math.sin(t * 0.55) > 0.82 ? 1 : Math.sin(t * 0.55 + 2.4) > 0.82 ? -1 : 0;
    glance += (looking - glance) * ease * 0.6;
    face.set(open, happy, glance);

    if (tail && form.tail) {
      const quick = 1 + happy * 0.8;
      const wag = mood.still ? 0 : Math.sin(t * form.tail.speed * quick) * form.tail.swing * quick;
      if (form.tail.speed > 5) tail.rotation.z = wag;
      else tail.rotation.y = wag;
    }

    if (wings.length) {
      const fast = i === 3;
      const flap = mood.still ? 0.2 : Math.sin(t * (fast ? 9 : 4)) * (fast ? 0.5 : 0.28) + 0.15;
      wings[0]!.rotation.z = flap;
      wings[1]!.rotation.z = -flap;
      float.position.y = HOVER[i]! + (mood.still ? 0 : Math.sin(t * 1.7) * 0.035);
    }
  };

  tick(0, { busy: false, hover: false, still: true });
  last = -1;
  return { group, tick };
}
