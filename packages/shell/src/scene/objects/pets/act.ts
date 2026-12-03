// What a creature tells the parts of it that are drawn and not sculpted (plan/37-creatures.md, Moves). A card that
// faces whoever looks has no joints and cannot be turned away, and a swarm has no body at all, so the rig says what
// it is doing and each part shows it its own way (`looks/motion.ts`, `looks/swarm.ts`): a drawn figure lies down
// on its side to sleep, turns edge on when it spins, and a swarm bursts wider or settles on the floor. One with no
// mouth shows that it is talking with three strokes over its head.
import { Box3, Mesh, Vector3 } from "three/webgpu";
import type { BufferGeometry, Object3D } from "three/webgpu";
import { building, geometryOf, rgb } from "../looks/build.ts";
import { cardMaterial } from "../looks/fill.ts";
import type { FlatMotion } from "../looks/motion.ts";
import { stroke } from "../looks/text.ts";

export type Acts = {
  /** Half how wide it stands and how tall, in its own units (about one tall). */
  wide: number;
  top: number;
  /**
   * `lie` 0 stood to 1 lain down. `turn` is how far it has turned on the spot, in radians. `calm` 0 to 1 brings a
   * swarm down to the floor, `swell` throws it wider, and `say` is how far a mouth would be open on a word.
   */
  set(lie: number, turn: number, calm: number, swell: number, say: number): void;
};

/** The three strokes, fanned upward from a point. */
const RAYS: readonly (readonly [number, number, number])[] = [[0.62, 0.03, 0.1], [Math.PI / 2, 0.04, 0.13], [Math.PI - 0.62, 0.03, 0.1]];

const drawn = new Map<string, BufferGeometry>();

/** The strokes in one colour: the same card for every creature that speaks in it. */
function raysOf(ink: string): Mesh {
  let card = drawn.get(ink);
  if (!card) {
    const b = building();
    for (const [a, from, to] of RAYS) stroke(b, [[Math.cos(a) * from, Math.sin(a) * from], [Math.cos(a) * to, Math.sin(a) * to]], 0.011, 8, 0.008, { x: 0, y: 0, z: 0, turn: 0, scale: 1, copy: 0 }, rgb(ink));
    card = geometryOf(b);
    card.userData.shared = true;
    drawn.set(ink, card);
    if (drawn.size > 64) drawn.delete(drawn.keys().next().value!);
  }
  const mesh = new Mesh(card, cardMaterial());
  mesh.name = "talk";
  const motion: FlatMotion = { flatSpin: 0, flatTurn: 0, flatSway: new Vector3(), flatRate: 0, flatLag: 0, flatViewer: 1, flatUpright: 0, flatTumble: new Vector3(), flatFrames: 1, flatFps: 0, flatAct: new Vector3(), flatFoot: new Vector3() };
  Object.assign(mesh.userData, motion);
  mesh.visible = false;
  return mesh;
}

/**
 * Finds what of a finished creature is drawn, as it stands at rest, and gives back the way to tell it what the
 * creature is doing. `group` is the whole of it and `trunk` the frame its body is sculpted in; `h` is how tall it
 * stands. `ink` is what a talking mark is drawn in, for one with no mouth; without it there is no mark.
 */
export function actsOf(group: Object3D, trunk: Object3D, h: number, ink: string | null): Acts {
  group.updateMatrixWorld(true);
  const back = group.matrixWorld.clone().invert();
  const foot = new Vector3().setFromMatrixPosition(group.matrixWorld);
  const box = new Box3();
  const flats: { act: Vector3; lift: number }[] = [];
  const swarms: Vector3[] = [];
  const one = new Box3();
  group.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const data = mesh.userData;
    const tall = new Vector3().setFromMatrixColumn(mesh.matrixWorld, 1).length() || 1;
    if (data.swarm) {
      // A swarm and its line say the same thing: the line was given the swarm's own numbers.
      data.swarmFloor = mesh.worldToLocal(foot.clone()).y;
      if (mesh.name === "line") return;
      swarms.push(data.swarmAct as Vector3);
      const middle = new Vector3().setFromMatrixPosition(mesh.matrixWorld).applyMatrix4(back);
      const reach = (data.swarmReach as Vector3).clone().multiplyScalar(tall);
      box.union(one.setFromCenterAndSize(middle, reach.multiplyScalar(2)));
      return;
    }
    if (mesh.name === "line" || !mesh.visible) return;
    if (data.flatAct) {
      (data.flatFoot as Vector3).copy(mesh.worldToLocal(foot.clone()));
      flats.push({ act: data.flatAct as Vector3, lift: 1 / tall });
    }
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    box.union(one.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld).applyMatrix4(back));
  });
  const wide = box.isEmpty() ? 0.3 : Math.max(Math.abs(box.min.x), Math.abs(box.max.x)) / h;
  const top = box.isEmpty() ? 1 : box.max.y / h;
  // The mark is there from the start and not drawn: it is measured with the rest, and costs one shared card.
  const rays = ink ? raysOf(ink) : null;
  if (rays) {
    rays.position.set(0, top + 0.03, 0);
    trunk.add(rays);
  }
  return {
    wide,
    top,
    set(lie, turn, calm, swell, say) {
      for (const f of flats) f.act.set(lie, turn, lie * wide * h * f.lift);
      for (const s of swarms) s.set(calm, swell, 0);
      if (!rays) return;
      rays.visible = say > 0.04 && lie < 0.5;
      rays.scale.setScalar(0.7 + 0.5 * say);
    },
  };
}
