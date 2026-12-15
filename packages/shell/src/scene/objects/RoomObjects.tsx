import { useFrame } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Group, Mesh, WebGPURenderer } from "three/webgpu";
import type { Engine, SceneSnapshot } from "../../engine/engine.ts";
import { iconFor } from "../../icons.ts";
import type { RoomObject } from "../../types.ts";
import { Arrival } from "./Arrival.tsx";
import { Egg } from "./Egg.tsx";
import { Furniture } from "./Furniture.tsx";
import { GEO } from "./geometry.ts";
import { makeMaterials } from "./materials.ts";
import type { Materials } from "./materials.ts";
import { ModuleTile } from "./ModuleTile.tsx";
import { momentPose } from "./moments.ts";
import { Roamer } from "./Roamer.tsx";
import { Trails } from "./trails/Trails.tsx";
import { WorkSparks } from "./WorkSparks.tsx";

const FOOTPRINT = { egg: 0.95, module: 0.9, hatchling: 0.7 } as const;
const DOT_AT = { egg: [0.3, 0.86, 0.12], module: [0.3, 0.76, 0.1], hatchling: [0.22, 0.62, 0.1] } as const;

/** One object standing still on the floor: the egg, or a tile. Placed, hoverable, pickable, and moved by moments. */
function Placed({ object, engine, mats }: { object: RoomObject; engine: Engine; mats: Materials }) {
  const group = useRef<Group>(null);
  const pool = useRef<Mesh>(null);
  const [hover, setHover] = useState(false);
  const s = useRef({ x: 0, z: 0, scale: 0, lift: 0, placed: false });

  useFrame((_, delta) => {
    const g = group.current;
    const at = engine.objectAt.get(object.id);
    if (!g || !at) return;
    const now = performance.now();
    const v = s.current;
    if (!v.placed) {
      v.x = at.x;
      v.z = at.z;
      v.placed = true;
    }
    // Objects stand in the room and fold away when you travel into something.
    const shown = engine.level === "room" ? 1 : 0;
    const k = engine.reduced ? 1 : 1 - Math.exp(-delta * 9);
    v.x += (at.x - v.x) * k;
    v.z += (at.z - v.z) * k;
    v.scale += (shown - v.scale) * k;
    v.lift += ((hover ? 1 : 0) - v.lift) * k;
    if (Math.abs(shown - v.scale) > 0.002 || Math.abs(at.x - v.x) > 0.002 || Math.abs((hover ? 1 : 0) - v.lift) > 0.01) engine.touch(120);

    const { y, dx, grow, spin } = momentPose(engine, object.id, now);
    const busy = object.busy && !engine.reduced;
    const bob = busy ? 0.03 + Math.sin(now / 260) * 0.03 : 0;
    g.position.set(v.x + dx, y + v.lift * 0.07 + bob, v.z);
    g.rotation.y = spin + (busy ? Math.sin(now / 900) * 0.3 : 0);
    g.scale.setScalar(Math.max(0.0001, v.scale * grow * (1 + v.lift * 0.04)));
    g.visible = v.scale > 0.01;
    const p = pool.current;
    if (p) {
      p.position.set(v.x + dx, 0.004, v.z);
      p.scale.setScalar(FOOTPRINT[object.kind] * v.scale * Math.max(0.2, 1 - y * 0.2));
      p.visible = g.visible;
    }
  });

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHover(true);
    if (engine.canvas) engine.canvas.style.cursor = "pointer";
  };
  const out = () => {
    setHover(false);
    if (engine.canvas) engine.canvas.style.cursor = "";
  };
  const pick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (engine.level === "room") engine.onPick?.(object.id);
  };

  return (
    <>
      <group ref={group} onClick={pick} onPointerOver={over} onPointerOut={out}>
        {object.kind === "egg" ? (
          <Egg stage={object.stage} mats={mats} />
        ) : (
          <ModuleTile icon={iconFor(object)} color={object.color} mats={mats} />
        )}
        {object.dot ? <mesh geometry={GEO.growthArrow} material={object.color ? mats.tile(object.color) : mats.tint} position={[...DOT_AT[object.kind]]} /> : null}
      </group>
      <mesh ref={pool} geometry={GEO.floor} material={mats.contact} renderOrder={1} />
    </>
  );
}

/**
 * Everything at room level: the egg at first, then the helpers and the pen, bean bags and board they live among.
 * With no helper the room is bare: the furniture pops up with the first one.
 */
export function RoomObjects({ engine, snap, renderer }: { engine: Engine; snap: SceneSnapshot; renderer: WebGPURenderer }) {
  const mats = useMemo(makeMaterials, []);
  const occupied = snap.objects.some(o => o.kind === "hatchling" && !o.orb);
  const [prepareCast] = useState(() => !occupied || engine.arrivals.waitingForFirstCast);
  useEffect(() => () => mats.dispose(), [mats]);
  useEffect(() => {
    mats.setAccent(snap.accent);
    mats.setDark(snap.dark);
  }, [mats, snap.accent, snap.dark]);
  return (
    <>
      <Arrival engine={engine} mats={mats} renderer={renderer} prepareCast={prepareCast} />
      {occupied ? <><Furniture engine={engine} snap={snap} mats={mats} /><WorkSparks engine={engine} snap={snap} mats={mats} /><Trails engine={engine} snap={snap} /></> : null}
      {snap.objects.map((o) => (o.kind === "hatchling" ? <Roamer key={o.id} object={o} engine={engine} mats={mats} /> : <Placed key={o.id} object={o} engine={engine} mats={mats} />))}
    </>
  );
}
