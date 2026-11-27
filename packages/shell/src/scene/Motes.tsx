import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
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
import { D_FOCUS, D_PEEK } from "../engine/constants.ts";
import type { Engine } from "../engine/engine.ts";
import type { SceneHandle } from "./mount.tsx";
import { shadowColour } from "./Studio.tsx";

const COUNT = 1500;
const WHITE = new Color("#ffffff");
const BOX = new Vector3(20, 5, 26);

/**
 * Tiny low-contrast motes through the depth of the room. Nearly still, with a slow drift; their
 * parallax during travel is what says you moved. They thin out in front of the panel being read.
 * WebGPU simulates them in a compute shader. The WebGL2 fallback places them in the vertex shader.
 */
function build(compute: boolean) {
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
    const sway = vec3(sin(u.t.mul(0.11).add(ph)), sin(u.t.mul(0.07).add(ph.mul(1.7))).mul(0.6), cos(u.t.mul(0.09).add(ph.mul(2.3)))).mul(0.45);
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
  const range = smoothstep(float(0.4), float(1.6), depth).mul(smoothstep(float(9), float(22), depth).oneMinus());
  const twinkle = hash(instanceIndex.add(99)).mul(0.6).add(0.4);
  const alpha = varying(clear.mul(range).mul(twinkle));
  const disc = smoothstep(float(0.12), float(0.5), length(uv().sub(0.5))).oneMinus();

  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false });
  material.positionNode = position;
  material.scaleNode = hash(instanceIndex.add(13)).mul(0.022).add(0.012);
  material.colorNode = u.color;
  material.opacityNode = disc.mul(alpha).mul(u.opacity);
  material.fog = false;

  const sprite = new Sprite(material);
  sprite.count = COUNT;
  sprite.frustumCulled = false;
  sprite.renderOrder = 5;
  return { u, init, step, sprite, material };
}

const fwd = new Vector3();
const corner = new Vector3();

export function Motes({ engine, handle, dark, accent }: { engine: Engine; handle: SceneHandle; dark: boolean; accent: string }) {
  const compute = (handle.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
  const motes = useMemo(() => build(compute), [compute]);

  useEffect(() => {
    motes.u.centre.value.copy(engine.camera.position).add(new Vector3(0, 0, -8)).setY(2.6);
    if (motes.init) handle.renderer.compute(motes.init);
    return () => motes.material.dispose();
  }, [motes, engine, handle]);

  useEffect(() => {
    // In the white room the motes are specks of the egg's colour, not grey dust.
    shadowColour(accent, motes.u.color.value);
    if (dark) motes.u.color.value.lerp(WHITE, 0.45);
    motes.u.opacity.value = dark ? 0.12 : 0.2;
  }, [motes, dark, accent]);

  useFrame((_, delta) => {
    const { u } = motes;
    const cam = engine.camera;
    const still = engine.reduced;
    const dt = still ? 0 : Math.min(delta, 0.05);
    u.dt.value = dt;
    u.t.value += dt;
    u.vel.value.copy(engine.camVel);
    fwd.set(0, 0, -1).applyQuaternion(cam.quaternion);
    u.centre.value.copy(cam.position).addScaledVector(fwd, 8).setY(2.6);

    // Keep the air clear in front of whatever is being read.
    let found = false;
    for (const p of engine.panels.values()) {
      const slot = engine.slotOf(p);
      if ((slot !== "focus" && slot !== "peek") || p.cur.opacity < 0.5) continue;
      const hw = (p.w * p.cur.scale) / 2;
      const hh = (p.h * p.cur.scale) / 2;
      let minX = 1, minY = 1, maxX = -1, maxY = -1;
      for (const [sx, sy] of [[-1, -1], [1, 1]] as const) {
        corner.set(sx * hw, sy * hh, 0).applyQuaternion(p.cur.quat).add(p.cur.pos).project(cam);
        minX = Math.min(minX, corner.x);
        maxX = Math.max(maxX, corner.x);
        minY = Math.min(minY, corner.y);
        maxY = Math.max(maxY, corner.y);
      }
      if (!found || slot === "peek") {
        u.clearRect.value.set(minX, minY, maxX, maxY);
        u.clearDepth.value = (slot === "peek" ? D_PEEK : D_FOCUS) + 0.4;
      }
      found = true;
    }
    if (!found) u.clearDepth.value = 0;

    const m = engine.moment;
    // A newcomer's burst is when it hatches, where its egg fell: the latest to hatch, when several come.
    const arriving = engine.arriving(performance.now()).filter((a) => a.frame.burst > 0).at(-1);
    if (arriving) u.burst.value.set(arriving.land.x, 0.3, arriving.land.z, arriving.frame.burst);
    else if (m && m.kind !== "first-launch") {
      const at = engine.objectAt.get(m.object);
      const t = (performance.now() - m.t0) / m.dur;
      if (at) u.burst.value.set(at.x, 0.6, at.z, Math.max(0, 1 - t) * 2.2);
    } else u.burst.value.w = 0;

    if (motes.step && dt > 0) handle.renderer.compute(motes.step);
  });

  return <primitive object={motes.sprite} />;
}
