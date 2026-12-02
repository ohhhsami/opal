// How a flat part moves by itself (plan/38-figure-look.md): it may turn in its own plane, tumble over about its
// own axes, drift back and forth, show its pictures one after another, and face whoever looks, wholly or standing
// upright. All of it is worked out where the part is drawn, from the clock, so a look needs no tick of its own and
// a creature moves exactly as it would without one.
import { abs, attribute, cameraProjectionMatrix, cos, cross, float, floor, max, mix, mod, modelScale, modelViewMatrix, normalize, sin, step, time, uniform, vec3, vec4 } from "three/tsl";
import { Color, Vector3 } from "three/webgpu";
import type { Node } from "three/webgpu";

/** Something a part says about itself in its `userData`, read as that part is drawn. One material serves every part. */
export const said = {
  number: (name: string): Node<"float"> => uniform(0).onObjectUpdate(({ object }) => (object?.userData[name] as number | undefined) ?? 0),
  vector: (name: string): Node<"vec3"> => uniform(new Vector3()).onObjectUpdate(({ object }, self) => (object?.userData[name] as Vector3 | undefined) ?? self.value),
  colour: (name: string): Node<"color"> => uniform(new Color()).onObjectUpdate(({ object }, self) => (object?.userData[name] as Color | undefined) ?? self.value),
};

/**
 * What a flat part says about its own motion. Every flat mesh carries all of these. `flatTumble` is in turns a
 * second about its own width, height and depth; `flatUpright` 1 stands it up facing the viewer; `flatFrames` is
 * how many pictures it shows in turn, `flatFps` times a second.
 */
export type FlatMotion = {
  flatSpin: number;
  flatTurn: number;
  flatSway: Vector3;
  flatRate: number;
  flatLag: number;
  flatViewer: number;
  flatUpright: number;
  flatTumble: Vector3;
  flatFrames: number;
  flatFps: number;
};

export const still = { flatUpright: 0, flatTumble: new Vector3(), flatFrames: 1, flatFps: 0 };

const angle = time.mul(said.number("flatSpin")).add(said.number("flatTurn"));
const turn2 = (v: Node<"vec3">): Node<"vec3"> => vec3(v.x.mul(cos(angle)).sub(v.y.mul(sin(angle))), v.x.mul(sin(angle)).add(v.y.mul(cos(angle))), v.z);

/** Turned over about x, then y, then z, by `a` radians each. */
export function tumbled(v: Node<"vec3">, a: Node<"vec3">): Node<"vec3"> {
  const [cx, sx, cy, sy, cz, sz] = [cos(a.x), sin(a.x), cos(a.y), sin(a.y), cos(a.z), sin(a.z)];
  const x1 = vec3(v.x, v.y.mul(cx).sub(v.z.mul(sx)), v.y.mul(sx).add(v.z.mul(cx)));
  const y1 = vec3(x1.x.mul(cy).add(x1.z.mul(sy)), x1.y, x1.z.mul(cy).sub(x1.x.mul(sy)));
  return vec3(y1.x.mul(cz).sub(y1.y.mul(sz)), y1.x.mul(sz).add(y1.y.mul(cz)), y1.z);
}
const tumbling = said.vector("flatTumble").mul(time).mul(Math.PI * 2);

/**
 * Whether a point belongs to the picture shown now: 1 or 0. A point of no picture in particular (frame -1) is
 * always shown. A point not shown is drawn nowhere, its line with it.
 */
export function shown(): Node<"float"> {
  const frame = attribute("frame", "float");
  const now = mod(floor(time.mul(said.number("flatFps"))), max(said.number("flatFrames"), float(1)));
  return max(step(frame, float(-0.5)), step(abs(frame.sub(now)), float(0.5)));
}

/** A point of a flat part, turned and drifted to where it is now. Each copy in a trail drifts a little after the one before. */
export function placed(position: Node<"vec3">): Node<"vec3"> {
  const beat = time.mul(said.number("flatRate")).mul(Math.PI * 2).sub(attribute("copy", "float").mul(said.number("flatLag")));
  return turn2(tumbled(position, tumbling)).add(said.vector("flatSway").mul(sin(beat))).mul(shown());
}

/** A direction on a flat part, turned as the part is. */
export const turned = (direction: Node<"vec3">): Node<"vec3"> => turn2(tumbled(direction, tumbling));

const viewer = said.number("flatViewer");
const upright = said.number("flatUpright");
const times = (matrix: Node<"mat4">, v: Node<"vec4">): Node<"vec4"> => matrix.mul(v) as unknown as Node<"vec4">;

/** The part's own up, its right and its front as the view sees it, when it stands upright and turns to face the view. */
function standing(): { centre: Node<"vec4">; right: Node<"vec3">; up: Node<"vec3">; front: Node<"vec3"> } {
  const centre = times(modelViewMatrix, vec4(0, 0, 0, 1));
  const up = normalize(times(modelViewMatrix, vec4(0, 1, 0, 0)).xyz);
  const toEye = normalize(centre.xyz.negate());
  const right = normalize(cross(up, toEye));
  return { centre, right, up, front: cross(right, up) };
}

const along = (s: ReturnType<typeof standing>, v: Node<"vec3">): Node<"vec3"> => s.right.mul(v.x).add(s.up.mul(v.y)).add(s.front.mul(v.z)).mul(modelScale.x);

/**
 * Where a point lands in the picture: as the part lies; facing the viewer, laid out square to the view about the
 * part's own middle; or upright, turned round its own height to face the view.
 */
export function inPicture(position: Node<"vec3">): Node<"vec4"> {
  const lying = times(modelViewMatrix, vec4(position, 1));
  const facing = times(modelViewMatrix, vec4(0, 0, 0, 1)).add(vec4(position.mul(modelScale), 0));
  const s = standing();
  const stood = s.centre.add(vec4(along(s, position), 0));
  return times(cameraProjectionMatrix, mix(mix(lying, facing, viewer), stood, upright));
}

/** A direction as the view sees it, by the same rule. */
export function inView(direction: Node<"vec3">): Node<"vec3"> {
  const s = standing();
  return mix(mix(times(modelViewMatrix, vec4(direction, 0)).xyz, direction.mul(modelScale), viewer), along(s, direction), upright);
}
