// The stars inside the giant (plan/48-onboarding.md): every point found inside its shape (figure.ts) is a star,
// seen through its dark skin (body.ts). They lie in bands and clouds the way a night sky does, thick here and
// nearly empty there, mostly white with a little of Opal's colours, and a few are large and have rays. Opal
// hides the ones behind it. They come with the skin, from the hand outward.
import { cameraPosition, cos, dot, float, hash, instanceIndex, instancedBufferAttribute, length, mix, mx_fractal_noise_float, mx_noise_float, pow, sin, smoothstep, step, uniform, uv, varying, vec3 } from "three/tsl";
import { AdditiveBlending, Color, InstancedBufferAttribute, Sprite, SpriteNodeMaterial } from "three/webgpu";
import type { Node } from "three/webgpu";
import { PALM, REACH } from "./body.ts";
import { giantPoints } from "./figure.ts";

type F = Node<"float">;
export type GiantColours = { deep: string; body: string; warm: string; rim: string };

export function buildGiant(count: number, colours: GiantColours) {
  const points = giantPoints(count);
  const held = new InstancedBufferAttribute(points.data, 4);
  const u = {
    /** 0 unseen, 1 all there. */
    show: uniform(0),
    t: uniform(0),
    px: uniform(0.001),
    gain: uniform(1),
    deep: uniform(new Color(colours.deep)),
    body: uniform(new Color(colours.body)),
    warm: uniform(new Color(colours.warm)),
    rim: uniform(new Color(colours.rim)),
  };
  const h = (n: number): F => hash(instanceIndex.add(n));
  const at = instancedBufferAttribute(held, "vec4");
  const white = vec3(1, 1, 1);

  // Each star comes when the front from the hand reaches it, from a little way off, and then only breathes.
  const front = u.show.mul(REACH).sub(length(at.xyz.sub(vec3(...PALM)))).sub(h(5).mul(3));
  const k = smoothstep(0, 3, front);
  const up = h(7).mul(2).sub(1);
  const round = h(9).mul(Math.PI * 2);
  const flat = up.mul(up).oneMinus().max(0).sqrt();
  const off = vec3(flat.mul(cos(round)), up, flat.mul(sin(round)));
  const breathe = vec3(sin(u.t.mul(0.3).add(h(15).mul(30))), cos(u.t.mul(0.23).add(h(21).mul(30))), sin(u.t.mul(0.27).add(h(25).mul(30)))).mul(0.05);
  const position = at.xyz.add(off.mul(k.oneMinus().mul(k.oneMinus()).mul(1.6))).add(breathe);

  // Bands and clouds: where the stars are thick.
  const band = mx_fractal_noise_float(at.xyz.mul(vec3(0.16, 0.1, 0.16)).add(3.7), 3, 2, 0.5);
  const thick = smoothstep(-0.1, 0.45, band);
  const tint = mx_noise_float(at.xyz.mul(0.13).add(11)).mul(0.5).add(0.5);
  // Opal lights the ones near it.
  const far = length(at.xyz);
  const near = float(1).div(far.mul(far).div(30).add(1));

  const large = step(0.9991, h(33));
  // Most are too faint to see alone: fewer where the sky inside is thin.
  const seen = step(h(31), mix(float(0.06), float(0.5), thick));
  const twinkle = sin(u.t.mul(h(35).mul(2.4).add(0.5)).add(h(37).mul(40))).mul(0.32).add(0.68);
  const bright = pow(h(39), 7);
  const base = mix(float(0.04), float(0.14), thick).add(bright.mul(0.85)).mul(seen).mul(near.mul(0.8).add(1));
  // Behind Opal: the line from the eye to the star passes within the ball before it gets there.
  const ray = position.sub(cameraPosition);
  const reach = length(ray);
  const along = dot(cameraPosition.negate(), ray.div(reach));
  const miss = dot(cameraPosition, cameraPosition).sub(along.mul(along));
  const hidden = step(miss, 1.02).mul(step(along, reach)).mul(step(0, along));
  const alpha = k.mul(twinkle).mul(base.add(large)).mul(hidden.oneMinus()).mul(u.gain);

  const cloud = mix(mix(u.deep, u.body, tint), u.warm, smoothstep(0.55, 0.95, tint).mul(0.8));
  const pale = mix(vec3(0.78, 0.84, 1), white, h(45));
  const colour = mix(mix(pale, cloud, thick.mul(0.5).mul(h(47))), mix(u.rim, white, 0.5), near.mul(0.5).add(large));
  const size = h(51).mul(h(51)).mul(1.1).add(1.1).add(bright.mul(1.8)).add(large.mul(h(53).mul(9).add(9)));

  const vAlpha = varying(alpha);
  const vColour = varying(colour);
  const vLarge = varying(large);
  const c = uv().sub(0.5).mul(2);
  const d = length(c);
  // A small star is a soft dot; a large one a point of light with four thin rays.
  const rays = float(0.012).div(c.x.abs().mul(c.y.abs()).mul(9).add(0.012)).mul(smoothstep(1, 0.1, d));
  const dotted = mix(smoothstep(0.25, 1, d).oneMinus(), pow(d.oneMinus().max(0), 5).mul(1.4).add(rays.mul(0.85)), vLarge);

  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending });
  material.sizeAttenuation = false;
  material.positionNode = position;
  material.scaleNode = size.mul(u.px);
  material.colorNode = vColour;
  material.opacityNode = dotted.mul(vAlpha);
  material.fog = false;

  const sprite = new Sprite(material);
  sprite.count = 0;
  sprite.frustumCulled = false;
  sprite.renderOrder = 3;
  sprite.visible = false;

  /** Finds more of the giant's points for a few milliseconds. Shows them once all are found. */
  const prepare = (ms: number): boolean => {
    if (sprite.count > 0) return true;
    if (!points.more(ms)) return false;
    held.needsUpdate = true;
    sprite.count = count;
    return true;
  };
  return { u, sprite, material, prepare };
}
