// A person, real or not: any creature, fully grown and on the wing (the room's own sculpted hatchlings, a Monster,
// or a figure someone made, packages/shell). Every body in the world is drawn in the outline look (plan/38-figure-look.md). It hangs in the air on quick wingbeats; moving, it turns to where it is going, lies forward
// into the air, banks into its turns and noses up or down as it climbs or sinks. Low and still, it lands and stands.
import * as THREE from "three";
import { FAR, clamp, ease, hash, normalizeAngle, turnTo } from "./config.ts";
import type { Billboard, Ctx, Figure } from "./ctx.ts";
import { dotTexture } from "./draw.ts";
import { brought, isMade, isSpecies, refFor, speciesFor as standInFor } from "./creatures.ts";
import { OUTLINE, makeCreature, onCreatures, resolveCreature, sculpt, type Made, type Species } from "./egg.ts";
import { figureDoc, want } from "./figures.ts";
import { sculptAhead, sculpted } from "./sculpting.ts";
import { mats } from "./stuff.ts";

/** A figure that can also be put somewhere at once, without the jump being read as a flight. */
export type Placed = Figure & { place(at: THREE.Vector3, face?: number): void };
/** `standIn` is what the stand-in for a made figure not yet held is picked by: a person's name. */
export type FigureOpts = { scale?: number; outline?: string; far?: boolean; look?: string; stage?: number; standIn?: string; atOnce?: boolean };

/** A move this long in one frame is being put somewhere, not flying there. */
const JUMP = 120;
/** This near the ground and this long still, it comes down and stands. */
const LAND = { height: 0.6, after: 0.5 } as const;
/** The creature's middle is about this far above its feet, in its own units: it turns and tips about there. */
const MIDDLE = 0.36;
const smooth = (x: number): number => x * x * (3 - 2 * x);

const coats = new Map<string, string>();
/** A creature's main colour: what it is from too far off to draw. One of the ten's is read from its own sculpture. */
export function coatOf(ref: string): string {
  if (!isSpecies(ref)) return (isMade(ref) ? figureDoc(ref)?.body[0]?.colour : brought(ref)?.colour) ?? "#ffc94d";
  const species: Species = ref;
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

/** Whether the page holds the body a reference names. A made figure it does not hold yet is asked for. */
const held = (ref: string): boolean => !isMade(ref) || resolveCreature(ref).known;
/** The body itself, or the stand-in its seed gives. The line is round everyone here, a stand-in as much as a figure. */
function body(ref: string, standIn: string, stage: number, phase: number, itself: boolean): Made {
  if (!held(ref)) void want(ref);
  return makeCreature(itself ? ref : standIn, stage, mats, { phase, look: OUTLINE });
}

export function makeFigure(ctx: Ctx, seed: string, opts: FigureOpts = {}): Placed {
  // `look` is a reference already chosen by the caller; left out, the figure the seed gives.
  const ref = refFor(opts.look, seed);
  const standIn = standInFor(opts.standIn ?? seed);
  const scale = opts.scale ?? 14;
  const phase = (hash(seed) % 628) / 100;
  const stage = clamp(Math.round(opts.stage ?? 4), 3, 4);
  // Itself when the page holds it and it is sculpted (sculpting.ts); the page's own person is sculpted on the spot.
  let itself = held(ref) && (opts.atOnce === true || sculpted(ref, stage));
  let pet = body(ref, standIn, stage, phase, itself);

  // The creature turns about its own middle, so a bank or a climb does not swing it off the spot.
  const group = new THREE.Group();
  const tip = new THREE.Group();
  tip.position.y = MIDDLE * scale;
  const hang = (): void => {
    pet.group.position.y = -MIDDLE * scale;
    pet.group.scale.setScalar(scale);
    tip.add(pet.group);
  };
  hang();
  group.add(tip);
  const dot = (coat: string): THREE.CanvasTexture => {
    let texture = dots.get(coat);
    if (!texture) dots.set(coat, (texture = dotTexture(coat)));
    return texture;
  };

  let far: Billboard | null = null;
  if (opts.far) {
    far = ctx.billboard(dot(coatOf(held(ref) ? ref : standIn)), scale * 0.9, scale * 0.9, { opacity: 0.9, fog: true, order: 7 });
    far.material.userData.shared = true;
    far.position.y = MIDDLE * scale;
    far.visible = false;
    group.add(far);
  }

  const move = new THREE.Vector3();
  let last: THREE.Vector3 | null = null;
  let facing = 0;
  let want = 1, shown = 1;
  // Standing before a card being read, it thins away, and whoever draws its name and bubble is told (sight.ts).
  let seen = 1;
  const middle = new THREE.Vector3();
  const clear = ctx.use.sight.add({ root: tip, ball: { at: middle, radius: scale * 0.6 }, fade: (k) => { seen = k; } });
  let pace = 0, turn = 0, climb = 0, still = 0;
  let landed = false;

  // A made figure the page does not hold is its stand-in until it comes. One being sculpted is nobody for that
  // half second, and then grows in: a stand-in would be a stranger in its place.
  let gone = false;
  const unseen = (): boolean => !itself && held(ref);
  const arrive = (): void => {
    if (gone || itself || !held(ref)) return;
    if (!sculpted(ref, stage)) return void sculptAhead(ref, stage).then(arrive);
    stop?.();
    itself = true;
    tip.remove(pet.group);
    pet = body(ref, standIn, stage, phase, true);
    hang();
    shown = 0;
    if (far) far.material.map = dot(coatOf(ref));
  };
  const stop = itself ? null : onCreatures(arrive);
  arrive();

  return {
    group,
    crown(out) {
      if (far?.visible) return group.localToWorld(out.set(0, far.position.y + far.scale.y / 2, 0));
      return pet.anchors.head.localToWorld(out.set(0, pet.crownHeight, 0));
    },
    fade(opacity) { want = clamp(opacity, 0, 1); },
    seen: () => seen,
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
      // Folded away, it is in nobody's way.
      middle.set(to.x, group.visible ? to.y + MIDDLE * scale : -1e6, to.z);
      if (!group.visible) return;
      group.position.copy(to);
      group.position.y += landed ? 0 : Math.sin(t * 1.6 + phase) * (o.bob ?? 0.3);
      group.rotation.y = facing;
      group.scale.setScalar(Math.max(0.001, size));

      const distant = far !== null && ctx.camera.position.distanceTo(to) > FAR.person;
      if (far) far.visible = distant;
      tip.visible = !distant && !unseen();
      if (!tip.visible) return;
      // Climbing it noses up, sinking it noses down: on top of the lean its own wings give it.
      tip.rotation.x = -climb * 0.42 * (landed ? 0 : 1);
      pet.tick(t, { busy: false, hover: false, still: false, pace, turn, alt: 0, down: landed });
    },
    dispose() {
      gone = true;
      clear();
      stop?.();
      if (far) ctx.drop(far);
      group.parent?.remove(group);
    },
  };
}

export function init(ctx: Ctx): void {
  ctx.use.figures = { make: (seed, opts) => makeFigure(ctx, seed, opts) };
}
