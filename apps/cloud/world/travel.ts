// Carrying the person and the view: a straight eased move, the long way to a search result (the way drawn, then a
// raised arc that stops short), and the push-in to read a card. One at a time; a new one takes over from the last.
import * as THREE from "three";
import type { WorldThing } from "@egg/schema/world";
import { CAMERA, STYLE, VIEW, clamp, ease, easeInOutCubic, lerp, normalizeAngle, turnTo } from "./config.ts";
import type { Ctx, Services, View } from "./ctx.ts";
import { init as veil } from "./focus.ts";
import { mats, shared } from "./stuff.ts";

/** How the person was carried this frame: along the arc, straight, or not at all. */
export type Carried = "arc" | "straight" | null;

const PREVIEW_MS = 850, ARRIVE_MS = 900;
/** How far the view goes to the person's own eyes while reading, and how fast. */
const READ_MIX = 0.62, MIX_RATE = 7.5;
/** Frames a read waits for its card to come out, before and after asking for it to be shown. */
const WAIT = { out: 10, shown: 20 } as const;
/** A card that is not out yet is taken to be this size. */
const CARD = { width: 12, height: 6.8 } as const;

type Straight = { kind: "straight"; from: THREE.Vector3; to: THREE.Vector3; yaw: [number, number]; pitch: [number, number]; radius: [number, number]; start: number; ms: number; done: (arrived: boolean) => void };
type Arc = { kind: "arc"; flying: boolean; start: number; ms: number; curve: THREE.CatmullRomCurve3; radius: [number, number]; yaw: number; pitch: number; dest: { x: number; z: number }; done: (arrived: boolean) => void };
/** The way drawn: a string of lacquer beads along it. `show` says how much of each bead is there, 0 to 1. */
type Route = { group: THREE.Group; show(k: number): void; from: THREE.Mesh; to: THREE.Mesh };
const BEAD = shared(new THREE.SphereGeometry(1, 14, 10));

let run: (dt: number, t: number) => Carried = () => null;
/** player.ts calls this first in its frame, so the person is carried before the figure and the view are set. */
export const advance = (dt: number, t: number): Carried => run(dt, t);

export function init(ctx: Ctx): void {
  const me = ctx.me;
  // A world of someone's own has no standing world: nothing to open, load or read there.
  const land = (): Services["land"] | undefined => ctx.use.land as Services["land"] | undefined;
  let flight: Straight | Arc | null = null;
  let route: Route | null = null;
  // Every move takes the next number. A read that wakes from waiting and finds another number has been overtaken.
  let serial = 0;
  let waiting = 0;
  let thing: WorldThing | null = null;
  let lastRead: string | null = null;
  let mix = 0, mixTo = 0, savedRadius = 0;
  let arrivedAt = -Infinity;
  let frames: (() => void)[] = [];
  const nextFrame = (): Promise<void> => new Promise((resolve) => frames.push(resolve));

  const ring = (inner: number, outer: number, segments: number, colour: string, opacity: number, fog = false): THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> => {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, segments), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour), transparent: true, opacity, side: THREE.DoubleSide, fog }));
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  };
  // A ring on the floor under where the person is being taken, and under the card being read.
  const marker = ring(9.4, 13.4, 64, STYLE.accents[0], 0.42, true);
  marker.visible = false;
  ctx.layers.routes.add(marker);

  const clearRoute = (): void => {
    if (route) ctx.drop(route.group);
    route = null;
  };
  const showRoute = (curve: THREE.CatmullRomCurve3, colour: string): void => {
    clearRoute();
    // The way is a string of beads in the place's colour, not a hairline: small ones with a larger one every fifth.
    const count = clamp(Math.round(curve.getLength() / 4.2), 10, 220);
    const beads = new THREE.InstancedMesh(BEAD, mats.tile(colour), count);
    beads.frustumCulled = false;
    beads.castShadow = true;
    const spot = new THREE.Object3D();
    const show = (k: number): void => {
      for (let i = 0; i < count; i += 1) {
        curve.getPointAt((i + 0.5) / count, spot.position);
        // The beads come up one after another along the way.
        const up = clamp(k * (count + 8) - i, 0, 8) / 8;
        spot.scale.setScalar(Math.max(0.001, (i % 5 === 0 ? 0.95 : 0.6) * up));
        spot.updateMatrix();
        beads.setMatrixAt(i, spot.matrix);
      }
      beads.instanceMatrix.needsUpdate = true;
    };
    show(0);
    const from = ring(2.2, 4.4, 40, colour, 0.46), to = ring(3, 5.6, 48, colour, 0.56);
    from.position.copy(curve.getPointAt(0)).setY(Math.max(1.2, curve.getPointAt(0).y - 1));
    to.position.copy(curve.getPointAt(1));
    const group = new THREE.Group();
    group.add(beads, from, to);
    ctx.layers.routes.add(group);
    route = { group, show, from, to };
  };

  /** Ends whatever is carrying the person, where it is. */
  const stop = (): void => {
    const was = flight;
    flight = null;
    clearRoute();
    was?.done(false);
  };
  const endReading = (): void => {
    if (!thing) return;
    thing = null;
    mixTo = 0;
    me.radius = clamp(savedRadius || me.radius, VIEW.minRadius, VIEW.maxRadius);
    ctx.emit("read", { thing: null });
  };

  const straight = (view: View, ms: number): Promise<boolean> => {
    stop();
    const l = me.limits;
    const to = new THREE.Vector3(clamp(view.x, l.minX, l.maxX), clamp(view.y, l.minY, l.maxY), clamp(view.z, l.minZ, l.maxZ));
    const yaw = view.yaw ?? me.yaw, pitch = clamp(view.pitch ?? me.pitch, CAMERA.pitchMin, CAMERA.pitchMax), radius = clamp(view.radius ?? me.radius, VIEW.minRadius, VIEW.maxRadius);
    if (!(ms > 0)) {
      me.pos.copy(to);
      me.yaw = normalizeAngle(yaw);
      me.pitch = pitch;
      me.radius = radius;
      return Promise.resolve(true);
    }
    return new Promise((done) => {
      flight = { kind: "straight", from: me.pos.clone(), to, yaw: [me.yaw, yaw], pitch: [me.pitch, pitch], radius: [me.radius, radius], start: performance.now(), ms, done };
    });
  };

  const travel = (dest: { x: number; y: number; z: number }, colour: string): Promise<boolean> => {
    stop();
    serial += 1;
    endReading();
    // The wall that was open closes for the flight; reading at the other end opens the new one.
    if (land()?.openTag()) land()!.open(null);
    const start = me.pos.clone();
    const way = new THREE.Vector3(dest.x - start.x, 0, dest.z - start.z);
    if (way.lengthSq() < 0.0001) way.set(-Math.sin(me.yaw), 0, -Math.cos(me.yaw));
    else way.normalize();
    // Stops 11 short of the place and 7 below it, facing it.
    const end = new THREE.Vector3(dest.x, dest.y, dest.z).addScaledVector(way, -11);
    end.y = Math.max(me.limits.minY, dest.y - 7);
    const distance = start.distanceTo(end);
    const middle = start.clone().lerp(end, 0.5);
    middle.y += Math.min(22, 8 + distance * 0.06);
    const curve = new THREE.CatmullRomCurve3([start, middle, end]);
    showRoute(curve, colour);
    marker.position.set(dest.x, 1.3, dest.z);
    // The place is asked for now, so it is built by the time the person is there.
    void land()?.load(dest.x, dest.z).catch((e: unknown) => ctx.toast((e as Error).message));
    return new Promise((done) => {
      flight = {
        kind: "arc", flying: false, start: performance.now(), ms: clamp(Math.round(distance * 58), 2600, 7200), curve,
        radius: [me.radius, clamp(20 + Math.min(8, distance * 0.03), VIEW.minRadius, VIEW.maxRadius)],
        yaw: Math.atan2(-way.x, -way.z), pitch: 0.18, dest: { x: dest.x, z: dest.z }, done,
      };
    });
  };

  /** Where to stand to read a card: back from it the way the person came, level with it, looking at its middle. */
  const readingView = (at: THREE.Vector3, width: number, height: number, normal: THREE.Vector3 | null): View => {
    const back = new THREE.Vector3(me.pos.x - at.x, 0, me.pos.z - at.z);
    if (back.lengthSq() < 0.0001 && normal) back.set(normal.x, 0, normal.z);
    if (back.lengthSq() < 0.0001) back.set(Math.sin(me.yaw), 0, Math.cos(me.yaw));
    back.normalize();
    const eye = at.clone().addScaledVector(back, Math.max(18, width * 1.35, height * 2.05));
    eye.y = at.y - 0.18;
    const flat = Math.max(0.0001, Math.hypot(at.x - eye.x, at.z - eye.z));
    return {
      x: eye.x, y: clamp(eye.y - VIEW.lookHeight, CAMERA.minY, CAMERA.maxY), z: eye.z,
      yaw: normalizeAngle(Math.atan2(-(at.x - eye.x), -(at.z - eye.z))), pitch: clamp(Math.atan2(at.y - eye.y, flat), CAMERA.pitchMin, CAMERA.pitchMax),
    };
  };

  const read = async (next: WorldThing): Promise<void> => {
    stop();
    const arriving = performance.now() - arrivedAt < 400;
    const l = land();
    if (l && l.openTag() !== next.tag) l.open(next.tag);
    const mine = (serial += 1);
    if (!thing) savedRadius = me.radius;
    thing = next;
    lastRead = next.id;
    mixTo = READ_MIX;
    ctx.emit("read", { thing: next });
    if (serial !== mine) return;
    let card = l?.card(next.id) ?? null;
    waiting += 1;
    try {
      for (let i = 0; !card && l && i < WAIT.out; i += 1) {
        await nextFrame();
        if (serial !== mine) return;
        card = l.card(next.id);
      }
      if (!card && l) {
        l.reveal(next);
        for (let i = 0; !card && i < WAIT.shown; i += 1) {
          await nextFrame();
          if (serial !== mine) return;
          card = l.card(next.id);
        }
      }
    } finally {
      waiting -= 1;
    }
    const view = card ? readingView(card.at, card.width, card.height, card.normal) : readingView(new THREE.Vector3(next.x, next.y, next.z), CARD.width, CARD.height, null);
    const ms = arriving ? ARRIVE_MS : clamp(Math.round(me.pos.distanceTo(new THREE.Vector3(view.x, view.y, view.z)) * 34), 680, 1500);
    await straight(view, ms);
  };

  const letGo = (): void => {
    serial += 1;
    stop();
    endReading();
  };

  ctx.use.fly = {
    to: (view, ms) => { serial += 1; endReading(); return straight(view, ms); },
    travel, read, letGo,
    busy: () => flight !== null || waiting > 0,
  };
  ctx.onEscape(() => {
    if (!thing && flight?.kind !== "arc") return false;
    letGo();
    return true;
  });

  run = (dt, t) => {
    const woken = frames;
    frames = [];
    for (const wake of woken) wake();

    if (mix !== mixTo || mixTo > 0) {
      mix += (mixTo - mix) * ease(dt, MIX_RATE);
      if (Math.abs(mixTo - mix) < 0.001) mix = mixTo;
      me.firstPerson = mix;
    }
    if (route) {
      route.from.rotation.z += dt * 0.9;
      route.to.rotation.z -= dt * 1.1;
      route.to.scale.setScalar(1 + Math.sin(t * 2.2) * 0.08);
    }
    const now = performance.now();
    const card = thing ? land()?.card(thing.id) : null;
    if (card) marker.position.set(card.at.x, 1.3, card.at.z);
    else if (thing && flight?.kind !== "arc") marker.position.set(thing.x, 1.3, thing.z);
    marker.visible = flight?.kind === "arc" || thing !== null || now - arrivedAt < 400;

    const f = flight;
    if (!f) return null;
    const p = clamp((now - f.start) / (f.kind === "arc" && !f.flying ? PREVIEW_MS : f.ms), 0, 1);
    if (f.kind === "straight") {
      const e = easeInOutCubic(p);
      me.pos.lerpVectors(f.from, f.to, e);
      me.radius = lerp(f.radius[0], f.radius[1], e);
      me.yaw = normalizeAngle(f.yaw[0] + turnTo(f.yaw[0], f.yaw[1]) * e);
      me.pitch = lerp(f.pitch[0], f.pitch[1], e);
      if (p >= 1) { flight = null; f.done(true); }
      return "straight";
    }
    if (!f.flying) {
      // The way is shown first. Nothing moves yet.
      route?.show(p);
      if (p >= 1) { f.flying = true; f.start = now; }
      return null;
    }
    const e = easeInOutCubic(p);
    f.curve.getPoint(e, me.pos);
    me.radius = lerp(f.radius[0], f.radius[1], e);
    // The view turns to the place softly; it is not locked to the path.
    me.yaw = normalizeAngle(me.yaw + turnTo(me.yaw, f.yaw) * Math.min(1, dt * 2.4));
    me.pitch += (f.pitch - me.pitch) * Math.min(1, dt * 2.2);

    if (p >= 1) {
      flight = null;
      clearRoute();
      arrivedAt = now;
      f.done(true);
    }
    return "arc";
  };

  veil(ctx, () => ({ id: thing?.id ?? (mix > 0 ? lastRead : null), mix }));
}
