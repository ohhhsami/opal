// Shared materials can draw a dark studio and a daylight world in the same frame.
import { attribute, length, mix, normalView, positionViewDirection, smoothstep, uniform, vec3 } from "three/tsl";
import type { Node } from "three/webgpu";

export const night = uniform(0).onRenderUpdate(({ scene }) => scene?.userData.creatureNight ? 1 : 0);
const pearl = vec3(1, 0.95, 1);
const luminance = vec3(0.2126, 0.7152, 0.0722);

/** Lift the darkest pigments in their own hue. Small motes need more light than a broad surface. */
export function pigment(c: Node<"vec3">, floor: number): Node<"vec3"> {
  const light = c.dot(luminance);
  const deficit = light.oneMinus().mul(floor).sub(light).max(0);
  const tint = c.add(vec3(0.035, 0.03, 0.05)).div(light.add(0.035));
  return c.add(tint.mul(deficit).mul(night));
}

export function rimInk(c: Node<"color">) {
  return mix(c, pearl, night.mul(0.48));
}

/** Interpolated across the actual pen stroke, so a crossing keeps each run's coloured edge. */
export function penInk(c: Node<"vec3">) {
  const across = length(attribute("penAcross", "vec2"));
  const core = smoothstep(0.12, 0.84, across).oneMinus();
  return mix(c, pearl, core.mul(night).mul(0.89));
}

/** The surface normal changes as the balls merge. Keep the pigment in the middle and catch the lip. */
export function blobInk(c: Node<"vec3">) {
  const rim = normalView.dot(positionViewDirection).clamp(0, 1).oneMinus().pow(2.6);
  const shade = normalView.y.mul(0.14).add(0.86);
  return mix(pigment(c, 0.095).mul(mix(1, shade, night)), pearl, rim.mul(night).mul(0.55));
}
