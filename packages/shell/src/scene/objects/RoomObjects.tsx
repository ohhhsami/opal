import { useFrame } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Group, Mesh } from "three/webgpu";
import type { Snapshot } from "../../core.ts";
import type { Engine } from "../../engine/engine.ts";
import { easeOut } from "../../engine/pose.ts";
import { iconFor } from "../../icons.ts";
import { speciesFor } from "../../types.ts";
import type { RoomObject } from "../../types.ts";
import { Egg } from "./Egg.tsx";
import { GEO } from "./geometry.ts";
import { Hatchling } from "./Hatchling.tsx";
import { makeMaterials } from "./materials.ts";
import type { Materials } from "./materials.ts";
import { ModuleTile } from "./ModuleTile.tsx";

const FOOTPRINT = { egg: 0.95, module: 0.9, hatchling: 0.7 } as const;
const DOT_AT = { egg: [0.3, 0.86, 0.12], module: [0.3, 0.76, 0.1], hatchling: [0.22, 0.62, 0.1] } as const;

/** One object standing on the floor: placed, hoverable, pickable, and moved by moments. */
function Placed({ object, engine, mats }: { object: RoomObject; engine: Engine; mats: Materials }) {
  const group = useRef<Group>(null);
  const pool = useRef<Mesh>(null);
  const [hover, setHover] = useState(false);
  const s = useRef({ x: 0, z: 0, scale: 0, lift: 0, placed: false });
  const seed = object.seed ?? object.id;
  const species = object.species ?? speciesFor(seed);
  // Each one keeps its own time, so a room of them never moves in step.
  const phase = useMemo(() => [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7) / 40, [seed]);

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

    let y = 0;
    let dx = 0;
    let grow = 1;
    let spin = 0;
    const t = engine.momentT(object.id, now);
    if (t >= 0) {
      const kind = engine.moment?.kind;
      if (kind === "arrival") {
        const e = easeOut(t / 0.75);
        y = (1 - e) * 4.2;
        dx = (1 - e) * -2.4;
        grow = 0.6 + 0.4 * e;
      } else if (kind === "growth") {
        grow = 1 + 0.2 * Math.sin(Math.PI * t);
        spin = easeOut(t) * Math.PI * 2;
      } else grow = easeOut(t * 1.7);
    }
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
  const menu = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    e.nativeEvent.preventDefault();
    if (engine.level === "room") engine.onMenu?.(object.id);
  };

  return (
    <>
      <group ref={group} onClick={pick} onContextMenu={menu} onPointerOver={over} onPointerOut={out}>
        {object.kind === "egg" ? (
          <Egg stage={object.stage} mats={mats} />
        ) : object.kind === "hatchling" ? (
          <Hatchling stage={object.stage} species={species} mats={mats} phase={phase} busy={object.busy} hover={hover} still={engine.reduced} />
        ) : (
          <ModuleTile icon={iconFor(object)} color={object.color} mats={mats} />
        )}
        {object.dot ? <mesh geometry={GEO.sphere} material={object.color ? mats.tile(object.color) : mats.tint} position={[...DOT_AT[object.kind]]} scale={0.05} /> : null}
      </group>
      <mesh ref={pool} geometry={GEO.floor} material={mats.contact} renderOrder={1} />
    </>
  );
}

/** Everything that stands on the floor at room level: the egg, modules, hatchlings. */
export function RoomObjects({ engine, snap }: { engine: Engine; snap: Snapshot }) {
  const mats = useMemo(makeMaterials, []);
  useEffect(() => () => mats.dispose(), [mats]);
  useEffect(() => {
    mats.setAccent(snap.accent);
    mats.setDark(snap.dark);
  }, [mats, snap.accent, snap.dark]);
  return (
    <>
      {snap.objects.map((o) => (
        <Placed key={o.id} object={o} engine={engine} mats={mats} />
      ))}
    </>
  );
}
