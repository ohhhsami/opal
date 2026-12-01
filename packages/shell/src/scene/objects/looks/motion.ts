// How a flat part moves by itself (plan/38-figure-look.md): it may turn in its own plane, drift back and forth,
// and face whoever looks. All of it is worked out where the part is drawn, from the clock, so a look needs no tick
// of its own and a creature moves exactly as it would without one.
import { attribute, cameraProjectionMatrix, cos, mix, modelScale, modelViewMatrix, sin, time, uniform, vec3, vec4 } from "three/tsl";
import { Color, Vector3 } from "three/webgpu";
import type { Node } from "three/webgpu";

/** Something a part says about itself in its `userData`, read as that part is drawn. One material serves every part. */
export const said = {
  number: (name: string): Node<"float"> => uniform(0).onObjectUpdate(({ object }) => (object?.userData[name] as number | undefined) ?? 0),
  vector: (name: string): Node<"vec3"> => uniform(new Vector3()).onObjectUpdate(({ object }, self) => (object?.userData[name] as Vector3 | undefined) ?? self.value),
  colour: (name: string): Node<"color"> => uniform(new Color()).onObjectUpdate(({ object }, self) => (object?.userData[name] as Color | undefined) ?? self.value),
};

/** What a flat part says about its own motion. Every flat mesh carries all of these. */
export type FlatMotion = { flatSpin: number; flatTurn: number; flatSway: Vector3; flatRate: number; flatLag: number; flatViewer: number };

const angle = time.mul(said.number("flatSpin")).add(said.number("flatTurn"));
const turn2 = (v: Node<"vec3">): Node<"vec3"> => vec3(v.x.mul(cos(angle)).sub(v.y.mul(sin(angle))), v.x.mul(sin(angle)).add(v.y.mul(cos(angle))), v.z);

/** A point of a flat part, turned and drifted to where it is now. Each copy in a trail drifts a little after the one before. */
export function placed(position: Node<"vec3">): Node<"vec3"> {
  const beat = time.mul(said.number("flatRate")).mul(Math.PI * 2).sub(attribute("copy", "float").mul(said.number("flatLag")));
  return turn2(position).add(said.vector("flatSway").mul(sin(beat)));
}

/** A direction on a flat part, turned as the part is. */
export const turned = (direction: Node<"vec3">): Node<"vec3"> => turn2(direction);

const viewer = said.number("flatViewer");
const times = (matrix: Node<"mat4">, v: Node<"vec4">): Node<"vec4"> => matrix.mul(v) as unknown as Node<"vec4">;

/** Where a point lands in the picture: as the part lies, or, facing the viewer, laid out square to the view about the part's own middle. */
export function inPicture(position: Node<"vec3">): Node<"vec4"> {
  const lying = times(modelViewMatrix, vec4(position, 1));
  const facing = times(modelViewMatrix, vec4(0, 0, 0, 1)).add(vec4(position.mul(modelScale), 0));
  return times(cameraProjectionMatrix, mix(lying, facing, viewer));
}

/** A direction as the view sees it, by the same rule. */
export function inView(direction: Node<"vec3">): Node<"vec3"> {
  return mix(times(modelViewMatrix, vec4(direction, 0)).xyz, direction.mul(modelScale), viewer);
}
