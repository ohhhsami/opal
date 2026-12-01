// A person, real or not: one of Egg's creatures, fully grown and on the wing (the room's own sculpted hatchlings,
// packages/shell). It hangs in the air on quick wingbeats; moving, it turns to where it is going, lies forward
// into the air, banks into its turns and noses up or down as it climbs or sinks. Low and still, it lands and stands.
import * as THREE from "three";
import { FAR, clamp, ease, hash, normalizeAngle, turnTo } from "./config.ts";
import type { Billboard, Ctx, Figure } from "./ctx.ts";
import { dotTexture } from "./draw.ts";
import { SPECIES, makePet, sculpt, speciesFor, type Species } from "./egg.ts";
import { mats } from "./stuff.ts";

/** A figure that can also be put somewhere at once, without the jump being read as a flight. */
export type Placed = Figure & { place(at: THREE.Vector3, face?: number): void };
export type FigureOpts = { scale?: number; outline?: string; far?: boolean; look?: string; stage?: number };

/** A move this long in one frame is being put somewhere, not flying there. */
const JUMP = 120;
/** This near the ground and this long still, it comes down and stands. */
const LAND = { height: 0.6, after: 0.5 } as const;
/** The creature's middle is about this far above its feet, in its own units: it turns and tips about there. */
const MIDDLE = 0.36;
const smooth = (x: number): number => x * x * (3 - 2 * x);

/** The creature a person is: the one they chose when it is one of Egg's, else the one their id gives them. */
export const speciesOf = (seed: string, look?: string): Species => (SPECIES.includes(look as Species) ? (look as Species) : speciesFor(seed));

const coats = new Map<Species, string>();
/** A creature's main colour, read from its own sculpture: what it is from too far off to draw. */
export function coatOf(species: Species): string {
  let coat = coats.get(species);
  if (coat) return coat;
  const colours = sculpt(species).body.getAttribute("color");
  const sum = new THREE.Color(0, 0, 0);
  for (let i = 0; i < colours.count; i += 16) { sum.r += colours.getX(i); sum.g += colours.getY(i); sum.b += colours.getZ(i); }
  const n = Math.ceil(colours.count / 16);
  coat = `#${new THREE.Color().setRGB(sum.r / n, sum.g / n, sum.b / n, THREE.LinearSRGBColorSpace).getHexString()}`;
  coats.set(species, coat);
  return coat;
}

const dots = new Map<string, THREE.CanvasTexture>();

export function makeFigure(ctx: Ctx, seed: string, opts: FigureOpts = {}): Placed {
  const species = speciesOf(seed, opts.look);
  const scale = opts.scale ?? 14;
  const phase = (hash(seed) % 628) / 100;
  const pet = makePet(species, clamp(Math.round(opts.stage ?? 4), 3, 4), mats, phase);

  // The creature turns about its own middle, so a bank or a climb does not swing it off the spot.
  const group = new THREE.Group();
  const tip = new THREE.Group();
  tip.position.y = MIDDLE * scale;
  pet.group.position.y = -MIDDLE * scale;
  pet.group.scale.setScalar(scale);
  tip.add(pet.group);
  group.add(tip);

  let far: Billboard | null = null;
  if (opts.far) {
    const coat = coatOf(species);
    let texture = dots.get(coat);
    if (!texture) dots.set(coat, (texture = dotTexture(coat)));
    far = ctx.billboard(texture, scale * 0.9, scale * 0.9, { opacity: 0.9, fog: true, order: 7 });
    far.material.userData.shared = true;
    far.position.y = MIDDLE * scale;
    far.visible = false;
    group.add(far);
  }

  const move = new THREE.Vector3();
  let last: THREE.Vector3 | null = null;
  let facing = 0;
  let want = 1, shown = 1;
  let pace = 0, turn = 0, climb = 0, still = 0;
  let landed = false;

  return {
    group,
    fade(opacity) { want = clamp(opacity, 0, 1); },
    place(at, face) {
      last = at.clone();
      if (face !== undefined) facing = normalizeAngle(face);
      group.position.copy(at);
      group.rotation.y = facing;
      pace = turn = climb = 0;
    },
    step(to, dt, t, o = {}) {
      const top = Math.max(0.0001, o.maxSpeed ?? 64.8);
      const span = Math.max(dt, 1 / 240);
      const given = typeof o.face === "number" ? o.face : null;
      if (!last) {
        last = to.clone();
        if (given !== null) facing = normalizeAngle(given);
      }
      move.subVectors(to, last);
      last.copy(to);
      if (move.lengthSq() > JUMP * JUMP) move.set(0, 0, 0);
      const k = ease(dt, 9);
      const flat = Math.hypot(move.x, move.z);
      const going = flat > 0.0005;

      // Faces where it is going; when still, the way it last faced or the way it is told to.
      const before = facing;
      facing = normalizeAngle(facing + turnTo(facing, given ?? (going ? Math.atan2(move.x, move.z) : facing)) * ease(dt, 7));
      turn += (clamp(turnTo(before, facing) / span, -6, 6) - turn) * ease(dt, 8);
      pace += (Math.min(1, flat / span / top) - pace) * k;
      climb += (clamp(move.y / span / (top * 0.6), -1, 1) - climb) * ease(dt, 5);

      // Low and still for a moment, it comes down, folds its wings and stands. Any move and it is up again.
      still = pace < 0.04 && Math.abs(climb) < 0.04 ? still + dt : 0;
      landed = o.land ?? (to.y <= LAND.height && still > LAND.after);

      shown += (want - shown) * ease(dt, 9);
      if (Math.abs(want - shown) < 0.004) shown = want;
      const size = smooth(clamp(shown, 0, 1));
      group.visible = size > 0.01;
      if (!group.visible) return;
      group.position.copy(to);
      group.position.y += landed ? 0 : Math.sin(t * 1.6 + phase) * (o.bob ?? 0.3);
      group.rotation.y = facing;
      group.scale.setScalar(Math.max(0.001, size));

      const distant = far !== null && ctx.camera.position.distanceTo(to) > FAR.person;
      if (far) far.visible = distant;
      tip.visible = !distant;
      if (distant) return;
      // Climbing it noses up, sinking it noses down: on top of the lean its own wings give it.
      tip.rotation.x = -climb * 0.42 * (landed ? 0 : 1);
      pet.tick(t, { busy: false, hover: false, still: false, pace, turn, alt: 0, down: landed });
    },
    dispose() {
      if (far) ctx.drop(far);
      group.parent?.remove(group);
    },
  };
}

export function init(ctx: Ctx): void {
  ctx.use.figures = { make: (seed, opts) => makeFigure(ctx, seed, opts) };
}
