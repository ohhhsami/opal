// The line of the outline look (plan/38-figure-look.md): every solid part is drawn a second time, turned inside out
// and grown along its normals, in the line's colour. The growing is done in the picture, not in the model, so the
// line is as wide on a far figure as the pen is, and never thinner than it can be seen.
import { roomPaint, worldFromClip } from "../../lamp-light.ts";
import { night, rimInk } from "./night.ts";
import { attribute, cameraProjectionMatrix, clamp, length, mix, modelViewMatrix, normalize, positionLocal, screenDPR, screenSize, uniform, vec4 } from "three/tsl";
import { BackSide, BufferAttribute, BufferGeometry, Color, Mesh, MeshBasicNodeMaterial } from "three/webgpu";
import type { Object3D } from "three/webgpu";
import type { Node } from "three/webgpu";
import { inPicture, inView, placed, said, shown, turned } from "./motion.ts";
import type { FlatMotion } from "./motion.ts";

/**
 * The pen. Its width is said on the page, not on the figure: `usual` pixels in a picture 1080 high, and in step
 * with the picture's height. A figure small in the picture is drawn a little finer, down to `fine` of that, and
 * one that fills it a little heavier, up to `heavy`: between the two the pen is `near` of the figure's height.
 * It is never under `least` pixels. `back` is how far behind a form its line is set, in pen widths.
 */
export const PEN = { usual: 3, fine: 0.7, heavy: 1.8, near: 0.011, least: 1.3, back: 3 } as const;

/** How much the view magnifies: a thing one unit tall, one unit off, fills this much of half the picture's height. */
const lens = uniform(1).onRenderUpdate(({ camera }) => camera?.projectionMatrix.elements[5] ?? 1);

// What turns a distance from the view into a depth, read off the camera; an eye without perspective keeps the depth it has.
const depthA = uniform(1).onRenderUpdate(({ camera }) => -(camera?.projectionMatrix.elements[10] ?? -1));
const depthB = uniform(0).onRenderUpdate(({ camera }) => camera?.projectionMatrix.elements[14] ?? 0);
const perspective = uniform(1).onRenderUpdate(({ camera }) => (camera?.projectionMatrix.elements[11] === -1 ? 1 : 0));

const shared: { solid?: MeshBasicNodeMaterial; flat?: MeshBasicNodeMaterial } = {};

/**
 * Where a point of the grown copy lands: the part's own place in the picture, moved outward by the pen's width.
 * `out` is the way out from the surface as the view sees it, and `reach` how far: where two flat faces meet it is
 * more than one, so a corner stays a corner.
 */
export function grown(clip: Node<"vec4">, out: Node<"vec3">, reach: Node<"float">): Node<"vec4"> {
  const wide = said.number("lineWide");
  const pen = screenSize.y.mul(PEN.usual / 1080).mul(said.number("linePen"));
  const perUnit = lens.mul(screenSize.y).mul(0.5).div(clip.w);
  const px = clamp(wide.mul(perUnit), pen.mul(PEN.fine).max(screenDPR.mul(PEN.least)), pen.mul(PEN.heavy).max(screenDPR.mul(night).mul(0.92)));
  const step = normalize(out).xy.mul(reach).mul(px).mul(2).div(screenSize).mul(clip.w);
  // Set back a little way, so a small bump on a form (a nose on a muzzle) draws no line of its own: the line is
  // drawn where one form passes in front of another, or of nothing. A part made of steps (cubes) is set back by a
  // step as well, so a step on its own surface draws no line either.
  const back = clip.w.add(px.div(perUnit).mul(PEN.back)).add(said.number("lineStep"));
  const depth = depthA.mul(back).add(depthB).div(back).mul(clip.w);
  return vec4(clip.xy.add(step), mix(clip.z, depth, perspective), clip.w);
}

/**
 * The material a line is drawn with: one for every solid part there is, one for every flat part (which may turn,
 * drift and face the viewer). A part says its own colour and width in its `userData`.
 */
export function lineMaterial(kind: "solid" | "flat"): MeshBasicNodeMaterial {
  const known = shared[kind];
  if (known) return known;
  const m = new MeshBasicNodeMaterial({ side: BackSide });
  m.name = `line-${kind}`;
  const hull = attribute("hull", "vec3");
  const clip = kind === "solid" ? times(cameraProjectionMatrix, times(modelViewMatrix, vec4(positionLocal, 1))) : inPicture(positionLocal);
  m.vertexNode = kind === "solid"
    ? grown(clip, times(modelViewMatrix, vec4(hull, 0)).xyz, length(hull))
    : grown(clip, inView(turned(hull)), length(hull).mul(shown()));
  if (kind === "flat") m.positionNode = placed(positionLocal);
  m.colorNode = roomPaint(rimInk(said.colour("lineColour")), worldFromClip(clip));
  m.userData.shared = true;
  return (shared[kind] = m);
}

const times = (matrix: Node<"mat4">, v: Node<"vec4">): Node<"vec4"> => matrix.mul(v) as unknown as Node<"vec4">;

const hulls = new WeakMap<BufferGeometry, BufferGeometry>();

/**
 * A shape to grow: the same points, and for each the way out. A sculpted solid's own normals already agree where
 * its faces meet. A shape with hard edges has several normals at one point, which would tear the line open at
 * every edge, so those are joined: the way out of a corner is the one that moves each of its faces out by one.
 */
export function hullOf(geometry: BufferGeometry): BufferGeometry {
  const known = hulls.get(geometry);
  if (known) return known;
  const g = new BufferGeometry();
  g.setAttribute("position", geometry.getAttribute("position"));
  if (geometry.index) g.setIndex(geometry.index);
  for (const group of geometry.groups) g.addGroup(group.start, group.count, group.materialIndex);
  g.setAttribute("hull", geometry.getAttribute("hull") ?? joined(geometry));
  for (const name of ["copy", "frame", "mote"]) {
    const a = geometry.getAttribute(name);
    if (a) g.setAttribute(name, a);
  }
  g.boundingSphere = geometry.boundingSphere;
  g.boundingBox = geometry.boundingBox;
  // Every figure of the same sculpture draws its line from this one: nobody letting go of a figure may free it.
  g.userData.shared = true;
  hulls.set(geometry, g);
  return g;
}

function joined(geometry: BufferGeometry): BufferAttribute {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal") as BufferAttribute | undefined;
  if (!normal) {
    const made = geometry.clone();
    made.computeVertexNormals();
    return made.getAttribute("normal") as BufferAttribute;
  }
  // Points at the same place are one corner. Its faces are the different normals found there.
  const corners = new Map<string, number[]>();
  const key = (i: number) => `${Math.round(position.getX(i) * 1e4)},${Math.round(position.getY(i) * 1e4)},${Math.round(position.getZ(i) * 1e4)}`;
  let split = false;
  for (let i = 0; i < position.count; i++) {
    const k = key(i);
    const at = corners.get(k);
    if (at) {
      at.push(i);
      split = true;
    } else corners.set(k, [i]);
  }
  if (!split) return normal;
  const out = new Float32Array(position.count * 3);
  for (const at of corners.values()) {
    const faces: [number, number, number][] = [];
    for (const i of at) {
      const n: [number, number, number] = [normal.getX(i), normal.getY(i), normal.getZ(i)];
      if (!faces.some((f) => f[0] * n[0] + f[1] * n[1] + f[2] * n[2] > 0.999)) faces.push(n);
    }
    let [x, y, z] = [0, 0, 0];
    for (const f of faces) {
      x += f[0];
      y += f[1];
      z += f[2];
    }
    const l = Math.hypot(x, y, z) || 1;
    x /= l;
    y /= l;
    z /= l;
    // Long enough that each face moves out by one, and no longer than a sharp corner can bear.
    let least = 1;
    for (const f of faces) least = Math.min(least, f[0] * x + f[1] * y + f[2] * z);
    const reach = Math.min(2.2, 1 / Math.max(0.2, least));
    for (const i of at) out.set([x * reach, y * reach, z * reach], i * 3);
  }
  return new BufferAttribute(out, 3);
}

/**
 * Draws the line round one part: a grown copy that goes wherever the part goes. `root` is the figure it belongs
 * to, and `weight` how heavy its pen is, 1 being everyone's. `step` is how deep a step on its surface may be, in
 * the figure's units, and still draw no line: one cube, for a picture in cubes.
 */
export function lineRound(part: Mesh, root: Object3D, colour: Color, weight: number, motion?: FlatMotion, material?: MeshBasicNodeMaterial, step = 0): Mesh {
  const line = new Mesh(hullOf(part.geometry), material ?? lineMaterial(motion ? "flat" : "solid"));
  line.name = "line";
  line.userData.lineColour = colour;
  line.userData.linePen = weight;
  line.userData.lineWide = weight * PEN.near;
  line.userData.lineStep = step;
  Object.assign(line.userData, motion, part.userData.swarm ? { ...part.userData } : {});
  // How large the figure stands this frame, for the heavier pen of one that is very near.
  line.onBeforeRender = () => {
    const e = root.matrixWorld.elements;
    const scale = Math.hypot(e[4]!, e[5]!, e[6]!);
    line.userData.lineWide = weight * PEN.near * scale;
    line.userData.lineStep = step * scale;
  };
  line.frustumCulled = part.frustumCulled;
  line.castShadow = false;
  line.receiveShadow = false;
  part.add(line);
  return line;
}
