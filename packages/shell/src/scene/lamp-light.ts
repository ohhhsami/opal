// The same three sources light the physical materials and the drawn figures in the studio.
import { cameraProjectionMatrixInverse, cameraWorldMatrix, Fn, If, positionWorld, smoothstep, uniform, varying, vec3 } from "three/tsl";
import { Color, Vector3 } from "three/webgpu";
import type { Node, PointLight, Scene } from "three/webgpu";

export const LAMP_COLOURS = ["#36e3ff", "#ff50b4", "#a67aff"] as const;
export const LAMP_RANGE = 2.65;

const lightsOf = (scene: Scene | null | undefined) => scene?.userData.studioLamps as PointLight[] | undefined;
const active = uniform(0).onRenderUpdate(({ scene }) => lightsOf(scene)?.length ? 1 : 0);
const origin = new Vector3();
const lamps = LAMP_COLOURS.map((hex, i) => ({
  colour: vec3(...new Color(hex).toArray()),
  range: uniform(LAMP_RANGE).onRenderUpdate(({ scene }) => lightsOf(scene)?.[i]?.distance || LAMP_RANGE),
  position: uniform(new Vector3()).onRenderUpdate(({ scene }) => lightsOf(scene)?.[i]?.position ?? origin),
}));

/** A card facing the viewer or a travelling mote has a shader-drawn position. Use where it actually appears. */
export function worldFromClip(clip: Node<"vec4">) {
  return cameraWorldMatrix.mul(cameraProjectionMatrixInverse.mul(clip)).xyz;
}

/** Analogue of diffuse spill for flat paint. Sample it at the vertices, keeping the drawn tones and pen edges. */
export function roomPaint(colour: Node<"vec3">, at: Node<"vec3"> = positionWorld) {
  const spill = varying(Fn(() => {
    const light = vec3(0).toVar();
    If(active.greaterThan(0), () => {
      for (const lamp of lamps) {
        const near = smoothstep(0.12, lamp.range, at.distance(lamp.position)).oneMinus();
        light.addAssign(lamp.colour.mul(near.pow(2)));
      }
    });
    return light;
  })());
  const bounce = colour.dot(vec3(0.2126, 0.7152, 0.0722)).sqrt().mul(0.20);
  return colour.mul(active.mul(-0.32).add(1).add(spill.mul(0.85))).add(spill.mul(bounce));
}
