// How much of a move shows (plan/37-creatures.md, Moves): where the edges of everything a creature is drawn with
// are, in plain numbers, so a test can hold every figure to every move without a GPU. Solid pieces are where the
// rig puts them. Cards that face whoever looks and swarms are placed where they are drawn, so what the rig tells
// them (`act.ts`) is worked out again here, as someone stood in front of the creature would see it.
import { CREATURE_MOVES } from "@egg/schema/creature";
import type { CreatureMove } from "@egg/schema/creature";
import { Box3, Matrix4, Vector3 } from "three/webgpu";
import type { Mesh, Object3D } from "three/webgpu";
import type { Creature, Mood } from "./pet.ts";

const AWAKE: Mood = { busy: false, hover: false, still: false };
/** The moments a move is looked at, in seconds from its start: past its coming in, and across a few beats. */
const MOMENTS = [0.5, 0.8, 1.1, 1.4, 1.7, 2, 2.3];
/** What something that is not there counts as, against the same thing when it is: it came, or it went. */
const GONE = 0.12;

const seenAt = (o: Object3D, top: Object3D): boolean => {
  for (let at: Object3D | null = o; at && at !== top.parent; at = at.parent) if (!at.visible) return false;
  return true;
};

/** Every point looked at, three numbers each, in the creature's own frame and as parts of its height. One not drawn is not a number. */
export function seen(c: Creature): number[] {
  c.group.updateMatrixWorld(true);
  const back = new Matrix4().copy(c.group.matrixWorld).invert();
  const out: number[] = [];
  const put = (...points: Vector3[]) => points.forEach((p) => out.push(p.x / c.height, p.y / c.height, p.z / c.height));
  const [x, y, z, at, half] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const box = new Box3();
  c.group.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || mesh.name === "line" || mesh.material === undefined || (mesh.material as { name?: string }).name === "nothing") return;
    const data = mesh.userData;
    const m = new Matrix4().multiplyMatrices(back, mesh.matrixWorld);
    m.extractBasis(x, y, z);
    at.setFromMatrixPosition(m);
    if (!seenAt(mesh, c.group)) return put(...[0, 1, 2].map(() => new Vector3(NaN, NaN, NaN)));
    if (data.swarm) {
      const [calm, swell] = [(data.swarmAct as Vector3).x, (data.swarmAct as Vector3).y];
      const reach = data.swarmReach as Vector3;
      const floor = data.swarmFloor as number;
      const high = reach.y * (1 + swell);
      const local = (px: number, py: number) => new Vector3(px * (1 + 0.25 * calm), py + (floor + Math.abs(py) * 0.12 + 0.02 - py) * calm, 0).applyMatrix4(m);
      return put(local(0, 0), local(0, high), local(reach.x * (1 + swell), 0));
    }
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    mesh.geometry.boundingBox!.getSize(half).multiplyScalar(0.5);
    box.copy(mesh.geometry.boundingBox!);
    const middle = box.getCenter(new Vector3());
    let points: Vector3[];
    const act = data.flatAct as Vector3 | undefined;
    if (act && (data.flatViewer || data.flatUpright)) {
      // Laid out square to whoever looks, from in front: its own middle, its top edge and its right.
      const edge = Math.max(Math.abs(Math.cos(act.y)), 0.06);
      const up = data.flatUpright ? y.clone() : new Vector3(0, y.length(), 0);
      const right = data.flatUpright ? new Vector3().crossVectors(up, new Vector3(0, 0, 1)).normalize().multiplyScalar(x.length()) : new Vector3(x.length(), 0, 0);
      const lay = (px: number, py: number) => at.clone().addScaledVector(right, px * edge).addScaledVector(up, py);
      points = [lay(middle.x, middle.y), lay(middle.x, middle.y + half.y), lay(middle.x + half.x, middle.y)];
    } else points = [middle.clone().applyMatrix4(m), middle.clone().setY(middle.y + half.y).applyMatrix4(m), middle.clone().setX(middle.x + half.x).applyMatrix4(m)];
    if (act && act.x > 0) {
      // Lain down: turned over about its foot, in the picture, and lifted to rest on the floor.
      const a = (-Math.PI / 2) * act.x;
      const lift = act.z * y.length();
      points = points.map((p) => new Vector3(p.x * Math.cos(a) - p.y * Math.sin(a), p.x * Math.sin(a) + p.y * Math.cos(a) + lift, p.z));
    }
    put(...points);
  });
  return out;
}

/** A creature doing `move` (or only living, for `null`), looked at each of the moments. */
export function watched(c: Creature, move: CreatureMove | null, mood: Mood = AWAKE): number[][] {
  c.play(move);
  const frames: number[][] = [];
  let next = 0;
  for (let t = 0; next < MOMENTS.length; t += 1 / 30) {
    c.tick(t, mood);
    if (t >= MOMENTS[next]!) {
      frames.push(seen(c));
      next += 1;
    }
  }
  return frames;
}

/**
 * How far apart two watchings are, as a part of the creature's height: the furthest any one point is from where
 * it is in the other, at the moment they differ most. Something there in one and not in the other came or went.
 */
export function apart(a: number[][], b: number[][]): number {
  let most = 0;
  a.forEach((frame, f) => {
    const other = b[f]!;
    for (let i = 0; i + 2 < frame.length; i += 3) {
      const [here, there] = [Number.isFinite(frame[i]!), Number.isFinite(other[i]!)];
      if (here !== there) most = Math.max(most, GONE);
      else if (here) most = Math.max(most, Math.hypot(frame[i]! - other[i]!, frame[i + 1]! - other[i + 1]!, frame[i + 2]! - other[i + 2]!));
    }
  });
  return most;
}

/**
 * How much has to show, as a part of the creature's height: a move against standing, walking and running against
 * standing (they show by going along, and on the spot need only be seen), and any two moves against each other.
 */
export const SHOWN = { move: 0.08, going: 0.04, apart: 0.03 } as const;

/**
 * What of the moves does not show on a creature, in words, and nothing when every move does: each unlike standing
 * and unlike the others. `make` gives a new one of it each time, at a stage that stands on the floor.
 */
export function unshown(make: () => Creature): string[] {
  const each = CREATURE_MOVES.map((move) => watched(make(), move === "stand" ? null : move));
  const notes: string[] = [];
  CREATURE_MOVES.forEach((move, i) => {
    if (i === 0) return;
    const least = move === "walk" || move === "run" ? SHOWN.going : SHOWN.move;
    const far = apart(each[i]!, each[0]!);
    if (!(far > least)) notes.push(`${move} does not show: nothing of it is more than ${Math.round(far * 100)}% of its height from where it is standing`);
    for (let j = 1; j < i; j++) if (!(apart(each[i]!, each[j]!) > SHOWN.apart)) notes.push(`${CREATURE_MOVES[j]} and ${move} look the same`);
  });
  return notes;
}
