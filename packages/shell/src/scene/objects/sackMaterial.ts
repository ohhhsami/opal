// A bean bag's cloth: brushed and matte, one colour, with a soft lift where the light grazes it. The seams between
// its panels and round the patch on top are the same colour a shade deeper, drawn from the sack's uv and filtered
// to the pixel so they neither shimmer nor thicken with distance.
import { abs, clamp, float, fract, fwidth, max, mix, smoothstep, uniform, uv, vec3 } from "three/tsl";
import { Color, MeshPhysicalNodeMaterial } from "three/webgpu";
import { PANELS, PATCH } from "./beanBag.ts";

export function sackMaterial(color: string): MeshPhysicalNodeMaterial {
  const m = new MeshPhysicalNodeMaterial({ roughness: 0.95, metalness: 0, specularIntensity: 0.2, sheen: 0.7, sheenRoughness: 0.55 });
  const cloth = uniform(new Color(color));
  // Round it: a seam wherever two panels meet, from the floor up to the patch.
  const round = uv().x.mul(PANELS);
  const d = max(fwidth(round), 1e-5);
  const w = clamp(float(0.022), d, float(0.5));
  const near = abs(fract(round.add(0.5)).sub(0.5));
  const between = smoothstep(w.add(d), w.sub(d), near).mul(float(0.022).div(w).clamp(0, 1)).mul(smoothstep(PATCH, PATCH - 0.02, uv().y)).mul(smoothstep(0.1, 0.16, uv().y));
  // And one round the patch on top, where the panels end.
  const up = uv().y.sub(PATCH);
  const e = max(fwidth(up), 1e-5);
  const t = clamp(float(0.006), e, float(0.5));
  const ring = smoothstep(t.add(e), t.sub(e), abs(up)).mul(float(0.006).div(t).clamp(0, 1));
  const seam = max(between, ring);
  m.colorNode = mix(cloth, cloth.mul(0.66), seam.mul(0.85));
  m.sheenNode = mix(cloth, vec3(1, 1, 1), 0.5);
  return m;
}
