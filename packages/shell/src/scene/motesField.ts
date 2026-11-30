// The motes themselves: a field of tiny soft specks that fills a box round a point and wraps at its edges.
// Plain, with no React in it. The room's Motes drives one; anything else that wants Egg's air can drive its own.
import {
  Fn,
  cameraProjectionMatrix,
  cameraViewMatrix,
  cos,
  dot,
  exp,
  float,
  hash,
  instanceIndex,
  instancedArray,
  length,
  mod,
  sin,
  smoothstep,
  uniform,
  uv,
  varying,
  vec3,
  vec4,
} from "three/tsl";
import { Color, Sprite, SpriteNodeMaterial, Vector3, Vector4 } from "three/webgpu";
import type { Node } from "three/webgpu";

/**
 * How big a field is. The room's own numbers are the defaults. `size` is the smallest mote and how much larger
 * the largest is; `sway` how far one wanders when nothing simulates it; `near` and `far` the depths, from the
 * view, over which motes fade in and out.
 */
export type MotesLook = { count: number; box: readonly [number, number, number]; size: readonly [number, number]; sway: number; near: readonly [number, number]; far: readonly [number, number] };
export const ROOM_MOTES: MotesLook = { count: 1500, box: [20, 5, 26], size: [0.012, 0.022], sway: 0.45, near: [0.4, 1.6], far: [9, 22] };

/**
 * Tiny low-contrast motes through the depth of the room. Nearly still, with a slow drift; their
 * parallax during travel is what says you moved. They thin out in front of the panel being read.
 * WebGPU simulates them in a compute shader. The WebGL2 fallback places them in the vertex shader.
 */
export function buildMotes(compute: boolean, look: MotesLook = ROOM_MOTES) {
  const COUNT = look.count;
  const BOX = new Vector3(...look.box);
  const u = {
    centre: uniform(new Vector3()),
    dt: uniform(0),
    t: uniform(0),
    vel: uniform(new Vector3()),
    burst: uniform(new Vector4()),
    clearRect: uniform(new Vector4(0, 0, 0, 0)),
    clearDepth: uniform(0),
    color: uniform(new Color("#77776f")),
    opacity: uniform(0.5),
  };
  const box = vec3(BOX.x, BOX.y, BOX.z);
  const half = box.mul(0.5);
  const seed = () => vec3(hash(instanceIndex), hash(instanceIndex.add(7919)), hash(instanceIndex.add(104729)));
  const phase = () => hash(instanceIndex.add(31)).mul(6.2832);
  const wrap = (p: Node<"vec3">) => mod(p.sub(u.centre).add(half), box).sub(half).add(u.centre);

  let position;
  let init = null;
  let step = null;
  if (compute) {
    const store = instancedArray(COUNT, "vec3");
    init = Fn(() => {
      store.element(instanceIndex).assign(seed().sub(0.5).mul(box).add(u.centre));
    })().compute(COUNT);
    step = Fn(() => {
      const p = store.element(instanceIndex);
      const ph = phase();
      const drift = vec3(
        sin(u.t.mul(0.11).add(ph).add(p.y.mul(0.8))),
        sin(u.t.mul(0.07).add(ph.mul(1.7)).add(p.x.mul(0.5))).mul(0.6),
        cos(u.t.mul(0.09).add(ph.mul(2.3)).add(p.y.mul(0.6))),
      ).mul(0.05);
      p.addAssign(drift.mul(u.dt));
      // The air is dragged a little by the camera, so travel leaves a wake.
      p.addAssign(u.vel.mul(u.dt).mul(hash(instanceIndex.add(57)).mul(0.3)));
      const away = p.sub(u.burst.xyz);
      const push = exp(dot(away, away).mul(-0.7)).mul(u.burst.w);
      p.addAssign(away.div(length(away).add(0.05)).mul(push).mul(u.dt));
      p.assign(wrap(p));
    })().compute(COUNT);
    position = store.toAttribute();
  } else {
    const ph = phase();
    const sway = vec3(sin(u.t.mul(0.11).add(ph)), sin(u.t.mul(0.07).add(ph.mul(1.7))).mul(0.6), cos(u.t.mul(0.09).add(ph.mul(2.3)))).mul(look.sway);
    position = wrap(seed().sub(0.5).mul(box).add(sway));
  }

  const viewP = cameraViewMatrix.mul(vec4(position, 1));
  const clip = cameraProjectionMatrix.mul(viewP);
  const ndc = clip.xy.div(clip.w);
  const depth = viewP.z.negate();
  const m = float(0.12);
  const inX = smoothstep(u.clearRect.x.sub(m), u.clearRect.x, ndc.x).mul(smoothstep(u.clearRect.z, u.clearRect.z.add(m), ndc.x).oneMinus());
  const inY = smoothstep(u.clearRect.y.sub(m), u.clearRect.y, ndc.y).mul(smoothstep(u.clearRect.w, u.clearRect.w.add(m), ndc.y).oneMinus());
  const near = smoothstep(u.clearDepth, u.clearDepth.add(0.9), depth).oneMinus();
  const clear = inX.mul(inY).mul(near).oneMinus();
  const range = smoothstep(float(look.near[0]), float(look.near[1]), depth).mul(smoothstep(float(look.far[0]), float(look.far[1]), depth).oneMinus());
  const twinkle = hash(instanceIndex.add(99)).mul(0.6).add(0.4);
  const alpha = varying(clear.mul(range).mul(twinkle));
  const disc = smoothstep(float(0.12), float(0.5), length(uv().sub(0.5))).oneMinus();

  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false });
  material.positionNode = position;
  material.scaleNode = hash(instanceIndex.add(13)).mul(look.size[1]).add(look.size[0]);
  material.colorNode = u.color;
  material.opacityNode = disc.mul(alpha).mul(u.opacity);
  material.fog = false;

  const sprite = new Sprite(material);
  sprite.count = COUNT;
  sprite.frustumCulled = false;
  sprite.renderOrder = 5;
  return { u, init, step, sprite, material };
}
