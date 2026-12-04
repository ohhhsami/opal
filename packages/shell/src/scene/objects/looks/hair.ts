// Hair (plan/38-figure-look.md): locks that grow from a head, each a chain of points moved a little every picture,
// so it swings as the figure moves, trails behind it as it walks, lifts in a breeze and falls back into its style.
// It is the one part of a look that keeps state, and it keeps it in its own mesh: the step runs when the mesh is
// drawn, so a creature's tick is untouched. Each lock is drawn as a tapered tube of flat colour with the line round it.
import { roomPaint } from "../../lamp-light.ts";
import { night, pigment } from "./night.ts";
import { attribute, mix, normalView, smoothstep, vec3 } from "three/tsl";
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, MeshBasicNodeMaterial, Vector3 } from "three/webgpu";
import type { Color, Object3D } from "three/webgpu";
import type { CreatureLook, Hair } from "@egg/schema";
import { rgb } from "./build.ts";
import { lineRound } from "./line.ts";
import type { Dressed } from "./look.ts";

/** Points along a lock, its root among them, and sides round it. */
export const HAIR_POINTS = 12;
const SIDES = 6;
/** How hard it falls, in figure heights a second each second, and how hard the breeze blows. */
const FALL = 7;
const BREEZE = 1.2;
/** How much of its swing a lock keeps from one picture to the next, at sixty a second. */
const KEEP = 0.94;

let fill: MeshBasicNodeMaterial | null = null;
function hairMaterial(): MeshBasicNodeMaterial {
  if (fill) return fill;
  fill = new MeshBasicNodeMaterial();
  fill.name = "hair";
  const colour = pigment(attribute("color", "vec3"), 0.075);
  const sheen = smoothstep(0.48, 0.98, normalView.dot(vec3(-0.7, 0.35, 0.62)));
  fill.colorNode = roomPaint(mix(colour, vec3(1, 0.88, 0.98), sheen.mul(night).mul(0.22)));
  fill.userData.shared = true;
  return fill;
}

const v = (a: readonly number[]) => new Vector3(a[0], a[1], a[2]);

/** Where each lock lies when nothing moves it, in the creature's own units: from its root, out and down. */
export function styled(h: Hair): Vector3[][] {
  const locks: Vector3[][] = [];
  const middle = v(h.pos);
  const seg = h.length / (HAIR_POINTS - 1);
  const rise = (h.rise * Math.PI) / 180;
  for (let j = 0; j < h.count; j++) {
    const along = h.count === 1 ? 0 : h.cover >= 360 ? j / h.count - 0.5 : j / (h.count - 1) - 0.5;
    const a = ((h.turn + h.cover * along) * Math.PI) / 180;
    const round = new Vector3(Math.sin(a), 0, -Math.cos(a));
    const out = round.clone().multiplyScalar(Math.cos(rise)).add(new Vector3(0, Math.sin(rise), 0)).normalize();
    const side = new Vector3(Math.cos(a), 0, Math.sin(a));
    const lock = [middle.clone().addScaledVector(out, h.r)];
    for (let k = 1; k < HAIR_POINTS; k++) {
      const t = k / (HAIR_POINTS - 1);
      const f = (1 - h.lift) * Math.min(1, t * 3);
      const dir = out.clone().multiplyScalar(1 - f).add(new Vector3(0, -f, 0)).normalize();
      const p = lock[k - 1]!.clone().addScaledVector(dir, seg);
      // Kept off the scalp, as it is when it moves.
      const off = p.clone().sub(middle);
      const least = h.r + h.width;
      if (off.length() < least) p.copy(middle).addScaledVector(off.normalize(), least);
      lock.push(p);
    }
    if (h.curl > 0) {
      const wave = h.curl * Math.min(0.1, h.length * 0.12);
      lock.forEach((p, k) => {
        const t = k / (HAIR_POINTS - 1);
        p.addScaledVector(side, Math.sin(t * Math.PI * 5 + j) * wave * Math.min(1, t * 4));
      });
    }
    locks.push(lock);
  }
  return locks;
}

/** A tube round every lock, with the root inside the scalp and a point at the tip. Its points are set each picture. */
function tubes(h: Hair): BufferGeometry {
  const per = HAIR_POINTS * SIDES + 1;
  const n = h.count * per;
  const index: number[] = [];
  const colour = new Float32Array(n * 3);
  for (let j = 0; j < h.count; j++) {
    const base = j * per;
    const c = rgb(h.colours[j % h.colours.length]!);
    for (let i = 0; i < per; i++) colour.set(c, (base + i) * 3);
    for (let k = 0; k < HAIR_POINTS - 1; k++) {
      for (let s = 0; s < SIDES; s++) {
        const a = base + k * SIDES + s;
        const b = base + k * SIDES + ((s + 1) % SIDES);
        index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
      }
    }
    const tip = base + per - 1;
    const last = base + (HAIR_POINTS - 1) * SIDES;
    for (let s = 0; s < SIDES; s++) index.push(last + s, last + ((s + 1) % SIDES), tip);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("hull", new BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("color", new BufferAttribute(colour, 3));
  g.setAttribute("normal", g.getAttribute("hull"));
  g.setIndex(index);
  return g;
}

/** Writes the tubes round the chains, in the figure's own space. */
function shape(g: BufferGeometry, h: Hair, chains: Vector3[][]): void {
  const pos = g.getAttribute("position") as BufferAttribute;
  const hull = g.getAttribute("hull") as BufferAttribute;
  const per = HAIR_POINTS * SIDES + 1;
  const along = new Vector3();
  const across = new Vector3();
  const other = new Vector3();
  const ring = new Vector3();
  chains.forEach((chain, j) => {
    const base = j * per;
    // A frame carried down the lock, so the tube does not twist.
    along.subVectors(chain[1]!, chain[0]!).normalize();
    across.set(0, 1, 0).cross(along);
    if (across.lengthSq() < 1e-6) across.set(1, 0, 0).cross(along);
    across.normalize();
    for (let k = 0; k < HAIR_POINTS; k++) {
      const next = chain[Math.min(k + 1, HAIR_POINTS - 1)]!;
      const before = chain[Math.max(k - 1, 0)]!;
      const turned = new Vector3().subVectors(next, before).normalize();
      across.addScaledVector(turned, -across.dot(turned)).normalize();
      along.copy(turned);
      other.crossVectors(along, across);
      const r = h.width * (1 - h.taper * 0.85 * (k / (HAIR_POINTS - 1)));
      for (let s = 0; s < SIDES; s++) {
        const a = (s / SIDES) * Math.PI * 2;
        ring.copy(across).multiplyScalar(Math.cos(a)).addScaledVector(other, Math.sin(a));
        const i = base + k * SIDES + s;
        hull.setXYZ(i, ring.x, ring.y, ring.z);
        pos.setXYZ(i, chain[k]!.x + ring.x * r, chain[k]!.y + ring.y * r, chain[k]!.z + ring.z * r);
      }
    }
    const end = chain[HAIR_POINTS - 1]!;
    const r = h.width * (1 - h.taper * 0.85);
    pos.setXYZ(base + per - 1, end.x + along.x * r, end.y + along.y * r, end.z + along.z * r);
    hull.setXYZ(base + per - 1, along.x, along.y, along.z);
  });
  pos.needsUpdate = true;
  hull.needsUpdate = true;
}

/** One head of hair on one figure: its chains in the world, and how it moves them. */
function grow(creature: Dressed, h: Hair, line: Color, weight: number): Mesh {
  const anchor: Object3D = creature.anchors[h.at as keyof Dressed["anchors"]] ?? creature.anchors.head ?? creature.anchors.body ?? creature.group;
  const rest = styled(h);
  const lengths = rest.map((lock) => lock.map((p, k) => (k === 0 ? 0 : p.distanceTo(lock[k - 1]!))));
  const g = tubes(h);
  // Until it is first drawn, it lies as styled.
  creature.group.updateMatrixWorld(true);
  const onFigure = new Matrix4().copy(creature.group.matrixWorld).invert().multiply(anchor.matrixWorld);
  shape(g, h, rest.map((lock) => lock.map((p) => p.clone().applyMatrix4(onFigure))));
  const mesh = new Mesh(g, hairMaterial());
  mesh.name = "hair";
  mesh.frustumCulled = false;
  mesh.castShadow = false;

  const now = rest.map((lock) => lock.map(() => new Vector3()));
  const then = rest.map((lock) => lock.map(() => new Vector3()));
  const seen = rest.map((lock) => lock.map(() => new Vector3()));
  const middle = new Vector3();
  const toFigure = new Matrix4();
  const goal = new Vector3();
  const step = new Vector3();
  let last = -1;
  let ready = false;
  const move = () => {
    const at = performance.now() / 1000;
    if (at - last < 0.002) return;
    const dt = last < 0 ? 0 : Math.min(at - last, 1 / 20);
    last = at;
    const m = anchor.matrixWorld;
    const e = m.elements;
    const scale = Math.hypot(e[0]!, e[1]!, e[2]!);
    middle.set(...h.pos).applyMatrix4(m);
    const floor = creature.group.matrixWorld.elements[13]!;
    const root0 = goal.copy(rest[0]![0]!).applyMatrix4(m);
    // A figure that has jumped (just made, or set down somewhere else) starts again as styled.
    if (!ready || root0.distanceTo(now[0]![0]!) > h.length * scale * 2) {
      rest.forEach((lock, j) => lock.forEach((p, k) => { now[j]![k]!.copy(p).applyMatrix4(m); then[j]![k]!.copy(now[j]![k]!); }));
      ready = true;
    }
    const keep = Math.pow(KEEP, dt * 60);
    const pull = 0.003 + h.stiff * 0.3;
    rest.forEach((lock, j) => {
      const p = now[j]!;
      const q = then[j]!;
      p[0]!.copy(lock[0]!).applyMatrix4(m);
      q[0]!.copy(p[0]!);
      for (let k = 1; k < HAIR_POINTS; k++) {
        const t = k / (HAIR_POINTS - 1);
        step.subVectors(p[k]!, q[k]!).multiplyScalar(keep);
        q[k]!.copy(p[k]!);
        p[k]!.add(step);
        p[k]!.y -= FALL * scale * dt * dt * (1 - h.lift * 0.9);
        const gust = BREEZE * scale * dt * dt * t * (1 - h.stiff);
        p[k]!.x += Math.sin(at * 1.3 + j * 0.7 + t * 2) * gust;
        p[k]!.z += Math.cos(at * 0.9 + j * 1.3 + t * 1.5) * gust;
        // Toward its style: the more it holds it, and the nearer the root, the harder.
        p[k]!.lerp(goal.copy(lock[k]!).applyMatrix4(m), pull * (1 - 0.5 * t));
      }
      for (let pass = 0; pass < 2; pass++) {
        for (let k = 1; k < HAIR_POINTS; k++) {
          const to = p[k]!;
          step.subVectors(to, p[k - 1]!);
          to.copy(p[k - 1]!).addScaledVector(step.normalize(), lengths[j]![k]! * scale);
          step.subVectors(to, middle);
          const least = (h.r + h.width) * scale;
          if (step.length() < least) to.copy(middle).addScaledVector(step.normalize(), least);
          if (to.y < floor + h.width * scale) to.y = floor + h.width * scale;
        }
      }
    });
    toFigure.copy(creature.group.matrixWorld).invert();
    now.forEach((lock, j) => lock.forEach((p, k) => seen[j]![k]!.copy(p).applyMatrix4(toFigure)));
    shape(g, h, seen);
  };
  mesh.onBeforeRender = move;
  if (h.line) {
    const drawn = lineRound(mesh, creature.group, line, weight);
    drawn.frustumCulled = false;
    const own = drawn.onBeforeRender;
    // Whichever of the two is drawn first moves the hair, so the line never lags behind it.
    drawn.onBeforeRender = (...args) => {
      move();
      own.apply(drawn, args);
    };
  }
  return mesh;
}

/** Grows every head of hair of the look on the creature. */
export function hairOn(creature: Dressed, look: CreatureLook, line: Color): void {
  for (const h of look.hair ?? []) creature.group.add(grow(creature, h, line, look.line.weight));
}
