// A clear view of what is being read (plan/35-world.md). Whatever of the world stands between the view and the card
// (a tower, a topic, scenery, a cloud, someone else) thins away, and comes back when it no longer does or the
// reading ends. Never at once: it fades out and in (E14).
//
// Whoever draws something that can stand in the way offers it here. Each frame the space between the eye and the
// card is a pyramid: its point at the eye, its base the card. What reaches into it is in the way.
import * as THREE from "three";
import { clamp } from "./config.ts";
import type { Ctx, Standing } from "./ctx.ts";
import { ghost, type Ghost } from "./ghost.ts";
import type { WorldThing } from "@egg/schema/world";

/** Seconds to thin away and to come back. */
const OUT = 0.32, BACK = 0.45;
/** Only this near the card: farther, the person is still on the way and the world is left alone. */
const REACH = 240;
/** The pyramid is a little wider than the card. Wider still for what has already thinned, so nothing flickers at its edge. */
const PAD = { in: 1.16, out: 1.42 };
/** It ends this far before the card, so what stands beside or behind the card is not in the way. */
const GAP = 0.7;

type One = { it: Standing; ghost: Ghost | null; shown: number; blocked: boolean };

const smooth = (v: number): number => v * v * (3 - 2 * v);
let frame: (dt: number) => void = () => undefined;

export function init(ctx: Ctx): void {
  const all = new Set<One>();
  let thing: WorldThing | null = null;
  let calm = true;
  ctx.on("read", (e) => { thing = e.thing; });

  ctx.use.sight = {
    add(it) {
      const one: One = { it, ghost: it.root ? ghost(ctx, it.root) : null, shown: 1, blocked: false };
      all.add(one);
      return () => {
        all.delete(one);
        one.ghost?.dispose();
      };
    },
  };

  const tight = new THREE.Frustum(), loose = new THREE.Frustum();
  const across = new THREE.Vector3(), upward = new THREE.Vector3(), toward = new THREE.Vector3(), end = new THREE.Vector3();
  const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const ball = new THREE.Sphere();

  /** The space between the eye and a card, `pad` times the card's size. */
  function pyramid(out: THREE.Frustum, eye: THREE.Vector3, at: THREE.Vector3, pad: number): void {
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], i) => corners[i]!.copy(at).addScaledVector(across, x! * pad).addScaledVector(upward, y! * pad));
    for (let i = 0; i < 4; i += 1) {
      const side = out.planes[i]!.setFromCoplanarPoints(eye, corners[i]!, corners[(i + 1) % 4]!);
      if (side.distanceToPoint(at) < 0) side.negate();
    }
    out.planes[4]!.setFromNormalAndCoplanarPoint(toward, eye);
    out.planes[5]!.setFromNormalAndCoplanarPoint(end.copy(toward).negate(), corners[0]!.copy(at).addScaledVector(toward, -GAP));
  }

  function inWay(it: Standing, space: THREE.Frustum): boolean {
    if (it.box) return space.intersectsBox(it.box);
    if (it.ball) return space.intersectsSphere(ball.set(it.ball.at, it.ball.radius));
    return false;
  }

  // Added by `watch`, after every other part: what they set this frame is what is thinned.
  frame = (dt) => {
    const eye = ctx.camera.position;
    const card = thing ? ctx.use.land?.card(thing.id) ?? null : null;
    const far = card ? toward.subVectors(card.at, eye).length() : 0;
    const reading = !!card && far < REACH && far > GAP * 2;
    if (!reading && calm) return;
    if (reading) {
      toward.divideScalar(far);
      // A card faces the view, so its sides run along the view's own.
      across.set(1, 0, 0).applyQuaternion(ctx.camera.quaternion).multiplyScalar(card.width / 2);
      upward.set(0, 1, 0).applyQuaternion(ctx.camera.quaternion).multiplyScalar(card.height / 2);
      pyramid(tight, eye, card.at, PAD.in);
      pyramid(loose, eye, card.at, PAD.out);
    }
    calm = true;
    for (const one of all) {
      one.blocked = reading && inWay(one.it, one.blocked ? loose : tight);
      // Whole, it waits for its see-through shaders before it starts to thin.
      const want = one.blocked && (one.shown < 1 || !one.ghost || one.ghost.ready()) ? 0 : 1;
      if (one.shown === want && want === 1) continue;
      one.shown = clamp(one.shown + (want > one.shown ? dt / BACK : -dt / OUT), 0, 1);
      const shown = smooth(one.shown);
      one.ghost?.set(shown);
      one.it.fade?.(shown);
      calm = false;
    }
  };
}

/** The last part to come up: the thinning runs after every other part's frame. */
export function watch(ctx: Ctx): void {
  ctx.frame((dt) => frame(dt));
}
