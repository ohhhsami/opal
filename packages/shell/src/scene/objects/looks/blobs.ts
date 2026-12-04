// Blobs (plan/38-figure-look.md): a few balls that move by themselves, from the clock and their own numbers, and
// melt into one surface (`melt.ts`): a cloud that boils, water that drips, foam that rises. The surface is made
// again when the blob is drawn, up to thirty times a second, and drawn in flat colour with the figure's line.
import { roomPaint } from "../../lamp-light.ts";
import { blobInk } from "./night.ts";
import { attribute } from "three/tsl";
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicNodeMaterial } from "three/webgpu";
import type { Color, Object3D } from "three/webgpu";
import type { Blob, CreatureLook } from "@egg/schema";
import { rgb } from "./build.ts";
import { lineRound } from "./line.ts";
import type { Dressed } from "./look.ts";
import { melt } from "./melt.ts";
import type { Ball, Surface } from "./melt.ts";

/** Cells across a blob's longest side, points one blob may use, and how often it is made again. */
const CELLS = 22;
const MOST = 18000;
const EVERY = 1 / 30;
const TAU = Math.PI * 2;

let fill: MeshBasicNodeMaterial | null = null;
function blobMaterial(): MeshBasicNodeMaterial {
  if (fill) return fill;
  fill = new MeshBasicNodeMaterial();
  fill.name = "blob";
  fill.colorNode = roomPaint(blobInk(attribute("color", "vec3")));
  fill.userData.shared = true;
  return fill;
}

const rand = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Where every ball of a blob is at `time` seconds, and how large, in the creature's own units. */
export function ballsAt(b: Blob, time: number): Ball[] {
  const t = time * b.speed;
  const [px, py, pz] = b.pos;
  const [rx, ry, rz] = b.reach;
  const colours = b.colours.map(rgb);
  const colour = (i: number) => colours[i % colours.length]!;
  const balls: Ball[] = [];
  // Every kind but drift has one large ball the others leave and join.
  const big = b.kind !== "drift";
  if (big) balls.push({ x: px, y: py, z: pz, r: b.size * (1.5 + 0.06 * Math.sin(t * 1.7)), colour: colour(0) });
  for (let i = big ? 1 : 0; i < b.count; i++) {
    const [u, v, w] = [rand(i, 1), rand(i, 2), rand(i, 3)];
    if (b.kind === "drift") {
      balls.push({
        x: px + rx * Math.sin(t * (0.3 + u * 0.4) + v * TAU),
        y: py + ry * Math.sin(t * (0.25 + v * 0.3) + w * TAU),
        z: pz + rz * Math.sin(t * (0.35 + w * 0.3) + u * TAU),
        r: b.size * (0.8 + 0.2 * Math.sin(t * 1.3 + i)),
        colour: colour(i),
      });
    } else if (b.kind === "orbit") {
      const a = t * 0.9 * (1 + (i % 2) * 0.35) + (i / Math.max(1, b.count - 1)) * TAU;
      balls.push({ x: px + Math.cos(a) * rx, y: py + Math.sin(a * 2 + i) * ry, z: pz + Math.sin(a) * rz, r: b.size * (0.55 + 0.45 * u), colour: colour(i) });
    } else {
      // Out of the large ball, along a little way to one side, smaller as it goes, gone before it starts again.
      const f = (t * 0.4 + (i - 1) / Math.max(1, b.count - 1) + u * 0.1) % 1;
      const along = b.kind === "drip" ? -f * f : f;
      balls.push({
        x: px + (u - 0.5) * 2 * rx * f,
        y: py + along * ry,
        z: pz + (w - 0.5) * 2 * rz * f,
        r: b.size * (0.85 - 0.45 * f) * smooth(1, 0.8, f),
        colour: colour(i),
      });
    }
  }
  // A ball too small for the cells it is found in would come out cut, not round: it is gone a little sooner instead.
  return balls.filter((ball) => ball.r > Math.max(0.004, b.size * 0.3));
}

/** One blob on one figure: its surface, made again as its balls move. */
function grow(creature: Dressed, b: Blob, line: Color, weight: number): Mesh {
  const anchor: Object3D = creature.anchors[b.at as keyof Dressed["anchors"]] ?? creature.anchors.body ?? creature.anchors.root ?? creature.group;
  const surface: Surface = { position: new Float32Array(MOST * 3), normal: new Float32Array(MOST * 3), colour: new Float32Array(MOST * 3), count: 0 };
  const g = new BufferGeometry();
  const position = new BufferAttribute(surface.position, 3);
  const normal = new BufferAttribute(surface.normal, 3);
  const colour = new BufferAttribute(surface.colour, 3);
  g.setAttribute("position", position);
  g.setAttribute("normal", normal);
  // The line grows along the surface's own way out, so it moves with it.
  g.setAttribute("hull", normal);
  g.setAttribute("color", colour);
  const mesh = new Mesh(g, blobMaterial());
  mesh.name = "blob";
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  let drawn: Mesh | null = null;
  // Each figure's balls are out of step with every other's.
  const phase = Math.random() * 100;
  let last = -Infinity;
  const make = (time: number) => {
    const count = melt(ballsAt(b, time + phase), b.melt, CELLS, surface);
    g.setDrawRange(0, count);
    drawn?.geometry.setDrawRange(0, count);
    for (const a of [position, normal, colour]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, count * 3);
      a.needsUpdate = true;
    }
  };
  make(0);
  const move = () => {
    const now = performance.now() / 1000;
    if (now - last < EVERY) return;
    last = now;
    make(now);
  };
  mesh.onBeforeRender = move;
  if (b.line) {
    drawn = lineRound(mesh, creature.group, line, weight);
    drawn.frustumCulled = false;
    drawn.geometry.setDrawRange(0, g.drawRange.count);
    const own = drawn.onBeforeRender;
    drawn.onBeforeRender = (...args) => {
      move();
      own.apply(drawn, args);
    };
  }
  anchor.add(mesh);
  return mesh;
}

/** Grows every blob of the look on the creature. */
export function blobsOn(creature: Dressed, look: CreatureLook, line: Color): void {
  for (const b of look.blobs ?? []) grow(creature, b, line, look.line.weight);
}
