// The person: their figure, the keys and pointer that fly it, and the view that follows from behind.
// `ctx.me` is a point and a way of looking; every frame the person is moved, then the figure and the view are set
// from it. Nothing is smoothed here: the ease is in the figure's lean and in the carried moves of travel.ts.
import * as THREE from "three";
import { WORLD } from "@egg/schema/world";
import { CAMERA, PERSON, SPRINT, TILT, VIEW, clamp, normalizeAngle } from "./config.ts";
import { refFor } from "./creatures.ts";
import type { Ctx } from "./ctx.ts";
import { makeFigure } from "./figure.ts";
import { pick } from "./picking.ts";
import { makeTrail } from "./trail.ts";
import { advance } from "./travel.ts";
import { arriveBeside } from "./own/between.ts";

const PLANAR = ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"];
const MOVE = [...PLANAR, "q", "e"];
const WATCHED = new Set([...MOVE, "shift", " "]);
/** Arriving: how far out from the pillar's side and how high the person is, and how far back and above the view is from them. */
const ARRIVE = { out: 62, height: 11, back: 66, above: 21 } as const;
/** A press that wanders further than this, in pixels, is a drag and not a click. */
const CLICK = 4;

const keys = new Set<string>();
const has = (key: string): boolean => keys.has(key);
const editable = (el: unknown): boolean => el instanceof Element && el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !== null;
const axis = (plus: string[], minus: string[]): number => Number(plus.some(has)) - Number(minus.some(has));

/** The movement keys held now, for whoever moves the person in place of free flight. All zero while a text field has focus. */
export function heldMove(): { forward: number; right: number; up: number; sprint: boolean; jump: boolean } {
  if (editable(document.activeElement)) return { forward: 0, right: 0, up: 0, sprint: false, jump: false };
  return { forward: axis(["w", "arrowup"], ["s", "arrowdown"]), right: axis(["d", "arrowright"], ["a", "arrowleft"]), up: axis(["e"], ["q"]), sprint: has("shift"), jump: has(" ") };
}

export function init(ctx: Ctx): void {
  const me = ctx.me;
  const canvas = ctx.canvas;
  // The person is the creature they chose, else the one their name gives them: the one the panel shows.
  const name = (): string => ctx.use.net?.account()?.name ?? ctx.meta?.me?.name ?? ctx.use.net?.name() ?? "";
  const creature = (): string => refFor(me.look, name());
  let species = creature();
  let figure = makeFigure(ctx, "me", { scale: PERSON.me, look: species, standIn: name(), atOnce: true });
  figure.place(me.pos, me.yaw + Math.PI);
  ctx.layers.player.add(figure.group);
  const again = (): void => {
    if (creature() === species) return;
    species = creature();
    const facing = figure.group.rotation.y;
    figure.dispose();
    figure = makeFigure(ctx, "me", { scale: PERSON.me, look: species, standIn: name(), atOnce: true });
    figure.place(me.pos, facing);
    ctx.layers.player.add(figure.group);
  };
  ctx.on("look", again);
  ctx.on("meta", again);
  ctx.on("tell", (told) => { if (told.type === "ready") again(); });
  ctx.on("named", again);
  const trail = makeTrail(ctx);
  let reading = false;
  ctx.on("read", ({ thing }) => { reading = thing !== null; });

  // Keys. A key pressed while typing is not a movement key, and a key let go of is let go of wherever it happened.
  addEventListener("keydown", (e) => {
    if (editable(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (!WATCHED.has(key)) return;
    if (key === " " && e.target instanceof Element && e.target.closest("button, a, summary, [role=button]")) return;
    keys.add(key);
    if (MOVE.includes(key)) e.preventDefault();
  });
  addEventListener("keyup", (e) => void keys.delete(e.key.toLowerCase()));
  addEventListener("blur", () => keys.clear());

  // Drag to look round, wheel for distance. A press and release in one place is a click on the scene.
  let pointer: number | null = null;
  let lastX = 0, lastY = 0, dragged = 0;
  canvas.addEventListener("pointerdown", (e) => {
    if (pointer !== null) return;
    pointer = e.pointerId;
    dragged = 0;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerId !== pointer) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    dragged += Math.abs(dx) + Math.abs(dy);
    if (ctx.use.fly.busy()) return;
    me.yaw -= dx * CAMERA.dragYaw;
    me.pitch = clamp(me.pitch - dy * CAMERA.dragPitch, CAMERA.pitchMin, CAMERA.pitchMax);
  });
  const release = (e: PointerEvent, click: boolean): void => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    if (click && dragged <= CLICK) pick(ctx, e);
  };
  canvas.addEventListener("pointerup", (e) => release(e, true));
  canvas.addEventListener("pointercancel", (e) => release(e, false));
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (ctx.use.fly.busy()) return;
    me.radius = clamp(me.radius + e.deltaY * CAMERA.wheel, VIEW.minRadius, VIEW.maxRadius);
  }, { passive: false });

  // Free flight. Speed is at once: no gathering, no slowing, nothing to bump into.
  const forward = new THREE.Vector3(), right = new THREE.Vector3(), full = new THREE.Vector3(), going = new THREE.Vector3();
  let sprint = 0;
  const fly = (dt: number): boolean => {
    const still = editable(document.activeElement);
    const sprinting = !still && has("shift") && PLANAR.some(has);
    sprint = sprinting ? Math.min(SPRINT.rampSeconds, sprint + dt) : Math.max(0, sprint - (dt * SPRINT.rampSeconds) / SPRINT.decaySeconds);
    const intent = !still && MOVE.some(has);
    // Being carried, the keys do nothing: except that moving while reading lets go of the thing.
    if (ctx.use.fly.busy() && !(reading && intent)) { sprint = 0; return false; }
    const held = heldMove();
    if (!held.forward && !held.right && !held.up) return false;
    if (me.rooted) return false;
    if (reading || ctx.use.fly.busy()) ctx.use.fly.letGo();

    // Forward is the way the view looks, kept to the ground until the view tilts, then following it up or down.
    const sy = Math.sin(me.yaw), cy = Math.cos(me.yaw), cp = Math.cos(me.pitch);
    forward.set(-sy, 0, -cy);
    right.set(cy, 0, -sy);
    const tilt = clamp((Math.abs(me.pitch) - TILT.flat) / (TILT.free - TILT.flat), 0, 1);
    if (tilt > 0) forward.lerp(full.set(-sy * cp, Math.sin(me.pitch), -cy * cp), tilt).normalize();
    const hold = clamp(sprint / SPRINT.rampSeconds, 0, 1);
    const times = sprinting ? 1 + (SPRINT.most - 1) * hold * hold * (3 - 2 * hold) : 1;
    going.set(0, 0, 0).addScaledVector(forward, held.forward).addScaledVector(right, held.right);
    if (going.lengthSq() > 0) me.pos.addScaledVector(going.normalize(), dt * CAMERA.speed * times);
    const l = me.limits;
    me.pos.set(clamp(me.pos.x, l.minX, l.maxX), clamp(me.pos.y + held.up * dt * CAMERA.lift * times, l.minY, l.maxY), clamp(me.pos.z, l.minZ, l.maxZ));
    return true;
  };

  // The view circles a point a little above the person. Reading, it goes most of the way to the person's own eyes.
  const target = new THREE.Vector3(), eye = new THREE.Vector3(), ahead = new THREE.Vector3();
  const rig = (): void => {
    const sy = Math.sin(me.yaw), cy = Math.cos(me.yaw), sp = Math.sin(me.pitch), cp = Math.cos(me.pitch);
    const radius = clamp(me.radius, VIEW.minRadius, VIEW.maxRadius);
    const mix = clamp(me.firstPerson, 0, 1);
    target.copy(me.pos);
    target.y += VIEW.lookHeight;
    eye.set(target.x + sy * cp * radius, target.y - sp * radius, target.z + cy * cp * radius).lerp(target, mix);
    ahead.set(-sy * cp, sp, -cy * cp).multiplyScalar(48 * mix).add(target);
    ctx.camera.position.copy(eye);
    ctx.camera.lookAt(ahead);
    // So the parts that run after this one in the frame see this frame's view.
    ctx.camera.updateMatrixWorld();
  };

  const before = new THREE.Vector3();
  ctx.frame((dt, t) => {
    before.copy(me.pos);
    const carried = advance(dt, t);
    let flew = false;
    if (me.driver) me.driver(dt, t);
    else flew = fly(dt);
    const moved = me.pos.distanceToSquared(before) > 1e-8;
    me.moving = flew || carried !== null || (me.driver !== null && moved);
    // A straight carried move leaves no puffs: flying and the long arc do.
    if (carried !== "straight") trail.leave(before, me.pos, dt);
    trail.step(dt);
    figure.fade(me.firstPerson >= 0.55 ? 0 : 1);
    figure.step(me.pos, dt, t, { maxSpeed: CAMERA.speed * 1.35, bob: PERSON.bob });
    figure.crown(me.crown);
    rig();
  });

  // The opening shot. Before anything is known of the land, the middle of the world; then, once, the pillar that
  // matters most: the person low over the edge of its plaza, among the hatchlings, the view a little above and behind.
  const from = new THREE.Vector3(), at = new THREE.Vector3();
  const aim = (): void => {
    const dx = at.x - from.x, dy = at.y - from.y, dz = at.z - from.z;
    me.pos.set(at.x, clamp(at.y - VIEW.lookHeight, me.limits.minY, me.limits.maxY), at.z);
    me.radius = clamp(from.distanceTo(at), VIEW.minRadius, VIEW.maxRadius);
    me.yaw = normalizeAngle(Math.atan2(-dx, -dz));
    me.pitch = clamp(Math.atan2(dy, Math.max(0.0001, Math.hypot(dx, dz))), CAMERA.pitchMin, CAMERA.pitchMax);
    figure.place(me.pos, me.yaw + Math.PI);
  };
  // Everyone arrives looking at the same pillar, but not in the same spot: each a little to one side and up or down.
  const aside = (Math.random() - 0.5) * 30, lift = (Math.random() - 0.5) * 5;
  const open = (x: number, y: number, z: number, radius: number): void => {
    at.set(x + aside, y + ARRIVE.height + VIEW.lookHeight + lift, z + radius + ARRIVE.out);
    from.set(at.x, at.y + ARRIVE.above, at.z + ARRIVE.back);
    aim();
  };
  // Come back from a world someone built: the person starts beside its dome, and nothing else is chosen (own/between.ts).
  let aimed = arriveBeside(me), framed = aimed;
  if (aimed) figure.place(me.pos, me.yaw + Math.PI);
  ctx.on("meta", ({ bounds }) => {
    if (ctx.own || aimed || framed) return;
    aimed = true;
    const span = Math.max(1, bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ);
    open((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2, clamp(span * 0.08, 22, 42));
  });
  ctx.on("land", ({ pillars, tags }) => {
    if (framed || (pillars.length === 0 && tags.length === 0)) return;
    framed = true;
    if (ctx.use.fly.busy()) return;
    if (pillars.length > 0) {
      const first = pillars.reduce((best, p) => (p.importance > best.importance ? p : best));
      open(first.x, first.y, first.z, first.radius);
    } else {
      // No pillar yet: stand off from the middle of the topics there are.
      const box = new THREE.Box3().setFromPoints(tags.map((tag) => new THREE.Vector3(tag.x, tag.y, tag.z)));
      const middle = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
      const distance = Math.min(WORLD.cell * 2.8, Math.max(138, Math.max(size.x, size.z) * 0.56));
      at.set(middle.x, middle.y + Math.max(12, size.y * 0.14), middle.z);
      from.set(middle.x + distance * 0.42, at.y, middle.z + distance);
      aim();
    }
    void ctx.use.land.load(me.pos.x, me.pos.z).catch((e: unknown) => ctx.toast((e as Error).message));
  });
}
