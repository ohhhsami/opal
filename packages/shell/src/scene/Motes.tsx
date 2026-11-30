import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Color, Vector3 } from "three/webgpu";
import { D_FOCUS, D_PEEK } from "../engine/constants.ts";
import type { Engine } from "../engine/engine.ts";
import type { SceneHandle } from "./mount.tsx";
import { buildMotes } from "./motesField.ts";
import { shadowColour } from "./shadowColour.ts";

const WHITE = new Color("#ffffff");

const fwd = new Vector3();
const corner = new Vector3();

export function Motes({ engine, handle, dark, accent }: { engine: Engine; handle: SceneHandle; dark: boolean; accent: string }) {
  const compute = (handle.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
  const motes = useMemo(() => buildMotes(compute), [compute]);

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
