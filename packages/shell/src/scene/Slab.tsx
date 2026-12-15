import { useFrame } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { DoubleSide, MeshBasicNodeMaterial, PlaneGeometry, Quaternion, Vector3 } from "three/webgpu";
import type { Mesh } from "three/webgpu";
import type { Engine } from "../engine/engine.ts";
import type { PanelEntry } from "../engine/panels.ts";
import { ElementTexture } from "./elementTexture.ts";
import type { SceneHandle } from "./mount.tsx";
import { faceMaterial } from "./slabMaterial.ts";
import { LIGHT_DIR, ROOM_COLORS } from "./Studio.tsx";

/** Enough segments for the sheet to bow smoothly while it travels. */
const plane = new PlaneGeometry(1, 1, 28, 28);
const stop = (e: ThreeEvent<Event>) => e.stopPropagation();
const inverse = new Quaternion();
const rel = new Vector3();
const vel = new Vector3();

/** CSS 3D path: an unseen stand-in. It draws nothing and only casts the panel's shadow. */
function standInMaterial() {
  const material = new MeshBasicNodeMaterial({ side: DoubleSide });
  material.colorWrite = false;
  material.depthWrite = false;
  return material;
}

type Props = { entry: PanelEntry; engine: Engine; handle: SceneHandle; dark: boolean; accent: string };

/** One panel as an object in the room. It floats above the floor and casts a real shadow on it. */
export function Slab({ entry, engine, handle, dark, accent }: Props) {
  const mesh = useRef<Mesh>(null);
  const motion = useRef({ last: new Vector3(), at: 0, flex: 0, pointer: 0, pointerTarget: 0 });
  const waited = useRef(0);
  const onCanvas = engine.path === "canvas";

  const face = useMemo(() => {
    if (!onCanvas || !engine.canvas) return null;
    const source = new ElementTexture(entry.el, engine.canvas, handle.renderer);
    return { source, ...faceMaterial(source) };
  }, [onCanvas, engine, entry.el, handle.renderer]);
  const standIn = useMemo(() => (onCanvas ? null : standInMaterial()), [onCanvas]);

  useEffect(
    () => () => {
      face?.source.dispose();
      face?.material.dispose();
      standIn?.dispose();
    },
    [face, standIn],
  );

  useEffect(() => {
    if (!face) return;
    const c = dark ? ROOM_COLORS.dark : ROOM_COLORS.light;
    face.room.value.set(c.room);
    face.edge.value.set(dark ? "#4b4780" : "#ffffff");
    face.spectral.value = dark ? 0.26 : 0.62;
    face.accent.value.set(accent);
    face.shade.value = dark ? 0.08 : 0.035;
  }, [face, dark, accent]);

  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const { cur } = entry;
    m.position.copy(cur.pos);
    m.quaternion.copy(cur.quat);
    m.scale.set(entry.w * cur.scale, entry.h * cur.scale, 1);
    m.visible = cur.opacity > 0.02;
    m.castShadow = cur.opacity > 0.5;
    if (!face) return;
    if (face.source.sync(entry.w, entry.h, engine.view.dpr)) face.map.value = face.source.texture;
    face.size.value.set(entry.w, entry.h);
    face.fit.value.set((entry.w * engine.view.dpr) / face.source.width, (entry.h * engine.view.dpr) / face.source.height);
    face.opacity.value = cur.opacity;
    face.dim.value = cur.dim;
    face.blur.value = cur.blur;

    // What the shader needs to light and flex the sheet, all in the panel's own axes.
    const now = performance.now();
    const mo = motion.current;
    const dt = Math.min(0.1, Math.max(0.001, (now - mo.at) / 1000));
    inverse.copy(cur.quat).invert();
    rel.copy(cur.pos).sub(engine.camera.position);
    if (mo.at === 0) mo.last.copy(rel);
    vel.copy(rel).sub(mo.last).divideScalar(dt).applyQuaternion(inverse);
    mo.last.copy(rel);
    mo.at = now;
    const speed = vel.length();
    const moving = entry.moving || engine.camMoving;
    // Motion energy eases in and out. At rest it is exactly zero, so the sheet is exactly flat.
    const target = moving && !engine.reduced ? Math.min(1, speed / 7) : 0;
    mo.flex += (target - mo.flex) * (1 - Math.exp(-dt * (target > mo.flex ? 14 : 5)));
    if (!moving && mo.flex < 0.004) mo.flex = 0;
    if (mo.flex > 0) handle.kick();
    face.flex.value = mo.flex;
    if (speed > 0.001) face.bend.value.lerp(vel.divideScalar(speed), 1 - Math.exp(-dt * 10));
    face.unit.value = cur.scale;
    face.clock.value = now / 1000;
    face.light.value.copy(LIGHT_DIR).applyQuaternion(inverse);
    face.eye.value.copy(engine.camera.position).sub(cur.pos).applyQuaternion(inverse).divideScalar(Math.max(1e-6, cur.scale));
    mo.pointer += (mo.pointerTarget - mo.pointer) * (1 - Math.exp(-dt * 9));
    face.pointerOn.value = mo.pointer;
    // If the browser never hands over a drawing of the element, step down to the CSS 3D path.
    // Counted in drawn frames, so time spent in a hidden tab is not held against it.
    if (!face.source.ok && m.visible && entry.props.slot !== "hidden" && waited.current >= 0 && ++waited.current > 150) {
      waited.current = -1;
      handle.fail(face.source.error ?? new Error("HTML-in-Canvas drew nothing"));
    }
  });

  return (
    <mesh
      ref={mesh}
      geometry={plane}
      material={face?.material ?? standIn ?? undefined}
      onClick={onCanvas ? stop : undefined}
      onPointerOver={onCanvas ? stop : undefined}
      onPointerMove={onCanvas ? (e) => {
        e.stopPropagation();
        // The pointer is a light on the surface: a pool of white follows it.
        if (face && e.uv) { face.pointer.value.set((e.uv.x - 0.5) * entry.w, (e.uv.y - 0.5) * entry.h); motion.current.pointerTarget = 1; handle.kick(); }
      } : undefined}
      onPointerOut={onCanvas ? () => { motion.current.pointerTarget = 0; handle.kick(); } : undefined}
    />
  );
}
