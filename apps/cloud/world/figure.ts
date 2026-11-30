// A person, real or not: a human figure from the same shapes as the rest of the world. White toon body, an outline
// in the person's colour, a hoop turning at the waist, a small light above the head. About 12 tall, feet at 0.
// It does not walk. It hangs in the air, and when it moves it turns to where it is going and leans into it:
// a little at ordinary speed, flat out with arms back and legs trailing at full sprint.
import * as THREE from "three";
import { FAR, SPRINT, STYLE, accents, clamp, ease, hash, lerp, normalizeAngle, turnTo } from "./config.ts";
import type { Ctx, Figure } from "./ctx.ts";
import { outlineOf, toon } from "./draw.ts";
import { FAR_PICTURE, farPicture } from "./figure-far.ts";

/** A figure that can also be put somewhere at once, without the jump being read as a flight. */
export type Placed = Figure & { place(at: THREE.Vector3, face?: number): void };
export type FigureOpts = { scale?: number; outline?: string; far?: boolean };

/** How much wider than a body its outline is. */
const EDGE = 0.13;
/** The whole pose leans about this height, so a figure flat out stays where the person is. */
const WAIST = 6.4;
const NECK = 9.2, SHOULDER = 8.5, HIP = 4.5, HOOP = 5.5, LAMP = 13.1;
/** Speed over `maxSpeed` when flying without sprinting, and at full sprint. */
const ORDINARY = 1 / 1.35, FLAT_OUT = SPRINT.most / 1.35;
/** A move this long in one frame is being put somewhere, not flying there. */
const JUMP = 120;
const REST = { armOut: 0.2, legOut: 0.03 } as const;
const smooth = (x: number): number => x * x * (3 - 2 * x);

function part(parent: THREE.Object3D, shape: THREE.BufferGeometry, edge: THREE.BufferGeometry, material: THREE.Material, outline: string): THREE.Mesh {
  const mesh = new THREE.Mesh(shape, material);
  mesh.add(outlineOf(edge, outline, 1));
  parent.add(mesh);
  return mesh;
}

/** An arm or a leg: a capsule hanging from a joint it swings about. */
function limb(parent: THREE.Object3D, x: number, y: number, radius: number, length: number, material: THREE.Material, outline: string): THREE.Group {
  const joint = new THREE.Group();
  joint.position.set(x, y, 0);
  part(joint, new THREE.CapsuleGeometry(radius, length, 5, 12), new THREE.CapsuleGeometry(radius + EDGE, length, 5, 12), material, outline).position.y = -length / 2;
  parent.add(joint);
  return joint;
}

export function makeFigure(ctx: Ctx, seed: string, opts: FigureOpts = {}): Placed {
  const colours = accents(seed);
  const outline = opts.outline ?? STYLE.outline;
  const scale = opts.scale ?? 1;
  const white = toon(STYLE.white);

  const group = new THREE.Group();
  const detail = new THREE.Group();
  detail.scale.setScalar(scale);
  const frame = new THREE.Group();
  frame.position.y = WAIST;
  const body = new THREE.Group();
  body.position.y = -WAIST;
  frame.add(body);
  detail.add(frame);

  part(body, new THREE.CapsuleGeometry(1.12, 2.5, 6, 16), new THREE.CapsuleGeometry(1.12 + EDGE, 2.5, 6, 16), white, outline).position.y = 6.9;
  const head = new THREE.Group();
  head.position.y = NECK;
  body.add(head);
  part(head, new THREE.SphereGeometry(1.3, 24, 20), new THREE.SphereGeometry(1.3 + EDGE, 24, 20), white, outline).position.y = 1.45;
  // Hair: a cap over the top and back of the head, inside the head's own outline.
  const hair = new THREE.Mesh(new THREE.SphereGeometry(1.4, 24, 10, 0, Math.PI * 2, 0, 1.3), toon(colours.primary));
  hair.position.y = 1.45;
  hair.rotation.x = -0.46;
  head.add(hair);
  const dark = new THREE.MeshBasicMaterial({ color: new THREE.Color(STYLE.ink), transparent: true, fog: false });
  const eye = new THREE.SphereGeometry(0.17, 10, 10);
  for (const side of [-1, 1]) {
    const dot = new THREE.Mesh(eye, dark);
    dot.position.set(side * 0.47, 1.5, 1.2);
    head.add(dot);
  }
  const arms = [-1, 1].map((side) => limb(body, side * 1.45, SHOULDER, 0.4, 2.9, white, outline));
  const legs = [-1, 1].map((side) => limb(body, side * 0.56, HIP, 0.5, 3.7, white, outline));

  // The hoop is tipped a little, so its turning shows.
  const spin = new THREE.Group();
  spin.position.y = HOOP;
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(2.9, 0.2, 10, 42), new THREE.MeshBasicMaterial({ color: new THREE.Color(colours.primary), transparent: true, opacity: 0.9, fog: false }));
  hoop.rotation.x = Math.PI / 2 + 0.1;
  spin.add(hoop);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 16), toon(colours.tertiary));
  lamp.position.y = LAMP;
  body.add(spin, lamp);

  if (opts.far) {
    const lod = new THREE.LOD();
    const flat = ctx.billboard(farPicture(colours.primary, colours.tertiary, outline), FAR_PICTURE.width * scale, FAR_PICTURE.height * scale, { opacity: 0.9, fog: false, order: 7 });
    flat.position.y = FAR_PICTURE.y * scale;
    lod.addLevel(detail, 0);
    lod.addLevel(flat, FAR.person, FAR.personHysteresis);
    group.add(lod);
  } else group.add(detail);

  const materials = new Map<THREE.Material, number>();
  group.traverse((node) => {
    const material = (node as THREE.Mesh).material as THREE.Material | undefined;
    if (material) materials.set(material, material.opacity);
  });

  const phase = (hash(seed) % 628) / 100;
  const move = new THREE.Vector3();
  let last: THREE.Vector3 | null = null;
  let facing = 0;
  let shown = 1;
  // Each of these is eased towards what the speed asks for; the small sways and flutters are laid over them.
  const pose = { lean: 0, roll: 0, fly: 0, armBack: 0, armOut: REST.armOut as number, legBack: 0, legOut: REST.legOut as number };

  return {
    group,
    fade(opacity) {
      if (opacity === shown) return;
      shown = opacity;
      group.visible = opacity > 0.01;
      for (const [material, own] of materials) material.opacity = own * opacity;
    },
    place(at, face) {
      last = at.clone();
      if (face !== undefined) facing = normalizeAngle(face);
      group.position.copy(at);
      group.rotation.y = facing;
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
      const going = flat > 0.00001;
      // Faces where it is going; when still, the way it last faced.
      facing = normalizeAngle(facing + turnTo(facing, given ?? (going ? Math.atan2(move.x, move.z) : facing)) * k);
      group.rotation.y = facing;
      group.position.copy(to);
      group.position.y += Math.sin(t * 1.6 + phase) * (o.bob ?? 0.16);

      // The move as the figure feels it: ahead, to its right, upward.
      const pace = Math.min(SPRINT.most, flat / span / top);
      const ahead = going ? (move.x * Math.sin(facing) + move.z * Math.cos(facing)) / flat : 0;
      const aside = going ? (move.z * Math.sin(facing) - move.x * Math.cos(facing)) / flat : 0;
      const rise = clamp(move.y / span / (top * 0.5), -1, 1);
      const cruise = Math.min(1, pace / ORDINARY);
      const dash = smooth(clamp((pace - ORDINARY) / (FLAT_OUT - ORDINARY), 0, 1));
      const up = Math.max(0, rise) * (1 - cruise), down = Math.max(0, -rise) * (1 - cruise);

      const towards = (now: number, want: number): number => now + (want - now) * k;
      pose.lean = towards(pose.lean, clamp((0.3 * cruise + 0.95 * dash) * ahead - rise * (0.14 + 0.2 * cruise), -0.34, 1.4));
      pose.roll = towards(pose.roll, aside * Math.min(1, pace) * 0.22);
      pose.fly = towards(pose.fly, cruise);
      // Flying: arms swept back along the body, legs trailing. Climbing straight: arms reach up. Dropping: arms out.
      pose.armBack = towards(pose.armBack, 0.32 * cruise - 0.14 * dash - 2.5 * up);
      pose.armOut = towards(pose.armOut, lerp(REST.armOut + 0.16 * cruise - 0.2 * dash, 0.14, up) + 0.85 * down);
      pose.legBack = towards(pose.legBack, 0.34 * cruise - 0.22 * dash + 0.22 * down - 0.08 * up);
      pose.legOut = towards(pose.legOut, REST.legOut + 0.12 * down);

      const calm = 1 - pose.fly;
      frame.rotation.x = pose.lean + Math.sin(t * 0.7 + phase) * 0.02 * calm;
      frame.rotation.z = pose.roll + Math.sin(t * 0.9 + phase * 1.7) * 0.025 * calm;
      // The head stays up as the body goes flat: it looks where it flies.
      head.rotation.x = clamp(-pose.lean * 0.7, -0.9, 0.3);
      for (let i = 0; i < 2; i += 1) {
        const side = i === 0 ? -1 : 1;
        const arm = arms[i]!, leg = legs[i]!;
        arm.rotation.x = pose.armBack + Math.sin(t * 1.1 + phase + side * 0.6) * 0.05 * calm + Math.sin(t * 11 + phase + side * 1.3) * 0.035 * pose.fly;
        arm.rotation.z = side * pose.armOut;
        leg.rotation.x = pose.legBack + side * (Math.sin(t * 1.1 + phase) * 0.04 * calm + Math.sin(t * 12 + phase) * 0.06 * pose.fly);
        leg.rotation.z = side * pose.legOut;
      }
      spin.rotation.y += dt * 1.12;
      lamp.position.y = LAMP + Math.sin(t * 1.8 + phase) * 0.26;
    },
    dispose: () => ctx.drop(group),
  };
}

export function init(ctx: Ctx): void {
  ctx.use.figures = { make: (seed, opts) => makeFigure(ctx, seed, opts) };
}
