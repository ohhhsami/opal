import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CylinderGeometry, ExtrudeGeometry, Shape, TorusGeometry } from "three/webgpu";
import type { Group, Mesh } from "three/webgpu";
import type { Engine, SceneSnapshot } from "../../engine/engine.ts";
import type { Table } from "../../life/areas.ts";
import { BALL_R } from "../../life/ball.ts";
import { Board } from "./Board.tsx";
import { GEO } from "./geometry.ts";
import type { Materials } from "./materials.ts";
import { Tv } from "./Tv.tsx";
import { Booth } from "./Booth.tsx";

const NEST = { rim: new TorusGeometry(0.4, 0.13, 18, 56).rotateX(Math.PI / 2) };
const STEP = { base: new CylinderGeometry(0.2, 0.22, 1, 40).translate(0, 0.5, 0), top: new CylinderGeometry(0.21, 0.21, 0.1, 40) };
const STEPS = [0, 1, 2, 3, 4, 5, 6, 7];
const PAD = { base: new CylinderGeometry(1, 1, 0.07, 56), top: new CylinderGeometry(0.8, 0.8, 0.02, 56) };
const LOOKS = ["#ff7a2f", "#21c26b", "#f2489b", "#8c5cf5", "#f7b52c", "#14b8b0", "#f0464f", "#4d6bfa"];

/** A table set out for hatchlings who are talking. Each talk's table has its own colour and shape. It pops up. */
function TalkTable({ table, engine, mats }: { table: Table; engine: Engine; mats: Materials }) {
  const group = useRef<Group>(null);
  const grown = useRef(0);
  useFrame((_, delta) => {
    grown.current += (1 - grown.current) * (engine.reduced ? 1 : 1 - Math.exp(-delta * 7));
    if (grown.current < 0.995) engine.touch(120);
    group.current?.scale.setScalar(Math.max(0.0001, grown.current));
  });
  const top = mats.tile(LOOKS[table.look % LOOKS.length]!);
  return (
    <group ref={group} position={[table.x, 0, table.z]} scale={0.0001}>
      <mesh geometry={TABLE.foot} material={mats.felt("#fff3dc")} position={[0, 0.015, 0]} castShadow />
      <mesh geometry={TABLE.stem} material={mats.felt("#fff3dc")} position={[0, 0.15, 0]} castShadow />
      {table.look % 2 ? (
        <mesh geometry={TABLE.round} material={top} position={[0, 0.3, 0]} scale={[table.r, 1, table.r]} castShadow />
      ) : (
        <mesh geometry={TABLE.square} material={top} position={[0, 0.275, 0]} scale={[table.r, 1, table.r]} castShadow />
      )}
      <mesh geometry={TABLE.cup} material={mats.glyph} position={[table.r * 0.3, 0.352, table.r * 0.2]} />
      <mesh geometry={TABLE.cup} material={mats.glyph} position={[-table.r * 0.35, 0.352, -table.r * 0.1]} />
    </group>
  );
}

/** A flat soft slab lying on the floor: a squircle `rx` by `rz`, `thick` high. */
function slab(rx: number, rz: number, thick: number): ExtrudeGeometry {
  const shape = new Shape();
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const k = (Math.abs(c) ** 3.4 + Math.abs(s) ** 3.4) ** (-1 / 3.4);
    if (i === 0) shape.moveTo(c * k * rx, s * k * rz);
    else shape.lineTo(c * k * rx, s * k * rz);
  }
  return new ExtrudeGeometry(shape, { depth: thick * 0.4, bevelEnabled: true, bevelSize: thick * 0.6, bevelThickness: thick * 0.3, bevelSegments: 4, curveSegments: 4 }).rotateX(-Math.PI / 2);
}

const TABLE = { round: new CylinderGeometry(1, 1, 0.045, 56), square: slab(0.94, 0.94, 0.05), stem: new CylinderGeometry(0.045, 0.06, 0.26, 20), foot: new CylinderGeometry(0.19, 0.21, 0.03, 40), cup: new CylinderGeometry(0.034, 0.028, 0.055, 20) };

/**
 * What the hatchlings live among at room level: a mat to play on with a ball and a springy pad, a nest to sleep
 * in, a whiteboard that lists what they are doing and will do, and a table for each talk going on between them.
 * It all folds away with them on travel.
 */
export function Furniture({ engine, snap, mats }: { engine: Engine; snap: SceneSnapshot; mats: Materials }) {
  const root = useRef<Group>(null);
  const ball = useRef<Mesh>(null);
  const steps = useRef<Group>(null);
  const nestRef = useRef<Group>(null);
  const shown = useRef(0);
  const areas = useMemo(() => engine.living.life.areas, [engine, snap.reach]);
  const geo = useMemo(() => ({
    mat: slab(areas.pen.rx + 0.2, areas.pen.rz + 0.16, 0.016),
    edge: slab(areas.pen.rx + 0.27, areas.pen.rz + 0.23, 0.008),
  }), [areas]);
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);
  // The app opens live pictures only for TVs in a room that is in view.
  const watching = snap.level === "room" ? snap.tvs.map((t) => t.id).join(",") : "";
  useEffect(() => {
    engine.screens?.watch(watching ? watching.split(",") : []);
  }, [engine, watching]);
  useEffect(() => () => engine.screens?.watch([]), [engine]);

  useFrame((_, delta) => {
    const g = root.current;
    if (!g) return;
    const want = engine.level === "room" ? 1 : 0;
    shown.current += (want - shown.current) * (engine.reduced ? 1 : 1 - Math.exp(-delta * 9));
    g.scale.setScalar(Math.max(0.0001, shown.current));
    g.visible = shown.current > 0.01;
    const b = engine.living.life.ball;
    ball.current?.position.set(b.x, b.y, b.z);
    ball.current?.rotation.set(b.spin, b.roll, 0, "YXZ");
    // A step under each one at the board. It pops up when work starts and goes when it ends.
    const under = engine.living.life.steps();
    steps.current?.children.forEach((step, i) => {
      const at = under[i];
      const k = engine.reduced ? 1 : 1 - Math.exp(-delta * 9);
      const size = step.scale.x + ((at ? 1 : 0) - step.scale.x) * k;
      if (at) {
        step.position.set(at.x, 0, at.z);
        step.userData.h = at.h;
      }
      step.scale.set(Math.max(0.0001, size), Math.max(0.0001, size * (step.userData.h ?? 0.2)), Math.max(0.0001, size));
      step.visible = size > 0.01;
    });

    // The nest moves aside when the TVs need the middle of the back row.
    const n = engine.living.life.layout.nest;
    const home = nestRef.current;
    if (home) {
      const k = engine.reduced ? 1 : 1 - Math.exp(-delta * 6);
      home.position.x += (n.x - home.position.x) * k;
      home.position.z += (n.z - home.position.z) * k;
      if (Math.abs(n.x - home.position.x) > 0.002) engine.touch(120);
    }
  });

  const { pen, nest, pad } = areas;
  let offset = 0;
  return (
    <group ref={root} visible={false}>
      <mesh geometry={geo.edge} material={mats.matEdge} position={[pen.x, 0.001, pen.z]} receiveShadow />
      <mesh geometry={geo.mat} material={mats.mat} position={[pen.x, 0.004, pen.z]} receiveShadow />
      <group position={[pad.x, 0, pad.z]} scale={[pad.r, 1, pad.r]}>
        <mesh geometry={PAD.base} material={mats.tile("#14b8b0")} position={[0, 0.06, 0]} castShadow />
        <mesh geometry={PAD.top} material={mats.felt("#eafffb")} position={[0, 0.1, 0]} />
      </group>
      <mesh ref={ball} geometry={GEO.sphere} material={mats.tile("#f2489b")} scale={BALL_R} castShadow>
        <mesh geometry={GEO.band} material={mats.glyph} scale={0.93} />
      </mesh>

      <group ref={nestRef} position={[nest.x, 0, nest.z]} scale={nest.r / 0.46}>
        <mesh geometry={NEST.rim} material={mats.felt("#9a6bff")} position={[0, 0.11, 0]} scale={[1, 0.85, 1]} castShadow />
        <mesh geometry={GEO.sphere} material={mats.felt("#e4d6ff")} position={[0, 0.04, 0]} scale={[0.4, 0.1, 0.4]} />
      </group>

      <group ref={steps}>
        {STEPS.map((i) => (
          <group key={i} visible={false} scale={0.0001}>
            <mesh geometry={STEP.base} material={mats.tile("#f7b52c")} castShadow />
            <mesh geometry={STEP.top} material={mats.felt("#fff3dc")} position={[0, 1, 0]} />
          </group>
        ))}
      </group>

      {snap.tables.map((t) => <TalkTable key={t.id} table={t} engine={engine} mats={mats} />)}

      {snap.boards.map((rows, i) => {
        const start = offset;
        offset += rows.length;
        return <Board key={i} index={i} rows={rows} offset={start} engine={engine} snap={snap} mats={mats} />;
      })}
      {snap.tvs.map((t) => <Tv key={t.id} place={t} engine={engine} mats={mats} accent={snap.accent} />)}
      {snap.booths.map((b) => <Booth key={b.id} place={b} engine={engine} mats={mats} />)}
    </group>
  );
}
