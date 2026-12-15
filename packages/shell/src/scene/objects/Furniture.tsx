import { useFrame } from "@react-three/fiber";
import { FIRST_BUS_REVEAL } from "../../engine/first-bus.ts";
import { useEffect, useMemo, useRef } from "react";
import { CylinderGeometry } from "three/webgpu";
import type { Group, Mesh } from "three/webgpu";
import type { Engine, SceneSnapshot } from "../../engine/engine.ts";
import { penFloor, TILE } from "../../life/areas.ts";
import type { Table } from "../../life/areas.ts";
import { BALL_R } from "../../life/ball.ts";
import { BeanBags } from "./BeanBags.tsx";
import { Board } from "./Board.tsx";
import { Booth } from "./Booth.tsx";
import { GEO } from "./geometry.ts";
import type { Materials } from "./materials.ts";
import { rounded } from "./roundedBlock.ts";
import { Tv } from "./Tv.tsx";

/** A block lying flat: `w` by `d` on the floor and `h` high, standing on y = 0, its edges just eased. */
const block = (w: number, d: number, h: number, corner: number, bevel = 0.012) => rounded(w, d, corner, h - bevel * 2, bevel).rotateX(-Math.PI / 2).translate(0, h / 2, 0);

// The step at the board is a plain box, one high, stretched to the height its hatchling needs.
const STEP = { box: block(0.42, 0.38, 1, 0.04, 0.02), tread: block(0.36, 0.32, 0.03, 0.03, 0.006) };
const STEPS = [0, 1, 2, 3, 4, 5, 6, 7];
// The springy pad is a low square platform, one from its middle to a side.
const PAD = { base: block(2, 2, 0.075, 0.14, 0.02), top: block(1.62, 1.62, 0.02, 0.08, 0.006) };
const TABLE = {
  round: new CylinderGeometry(1, 1, 0.04, 56).translate(0, 0.02, 0),
  square: block(1.86, 1.86, 0.04, 0.12, 0.008),
  stem: new CylinderGeometry(0.032, 0.032, 0.26, 20),
  foot: new CylinderGeometry(0.2, 0.2, 0.016, 40),
  plate: block(0.36, 0.36, 0.016, 0.03, 0.004),
};
const LOOKS = ["#ff7a2f", "#21c26b", "#f2489b", "#8c5cf5", "#f7b52c", "#14b8b0", "#f0464f", "#4d6bfa"];

/** A table set out for hatchlings who are talking: a plain top on one leg, in its talk's own colour and shape. It pops up. */
function TalkTable({ table, engine, mats }: { table: Table; engine: Engine; mats: Materials }) {
  const group = useRef<Group>(null);
  const grown = useRef(0);
  useFrame((_, delta) => {
    grown.current += (1 - grown.current) * (engine.reduced ? 1 : 1 - Math.exp(-delta * 7));
    if (grown.current < 0.995) engine.touch(120);
    group.current?.scale.setScalar(Math.max(0.0001, grown.current));
  });
  const top = mats.tile(LOOKS[table.look % LOOKS.length]!);
  const round = table.look % 2 === 1;
  return (
    <group ref={group} position={[table.x, 0, table.z]} scale={0.0001}>
      <mesh geometry={round ? TABLE.foot : TABLE.plate} material={mats.body} position={[0, round ? 0.008 : 0, 0]} castShadow />
      <mesh geometry={TABLE.stem} material={mats.body} position={[0, 0.14, 0]} castShadow />
      <mesh geometry={round ? TABLE.round : TABLE.square} material={top} position={[0, 0.27, 0]} scale={[table.r, 1, table.r]} castShadow />
    </group>
  );
}

/**
 * What the hatchlings live among at room level: a rectangle of carpet tiles to play on, with a ball and a springy
 * pad; bean bags to sleep on; a whiteboard that lists what they are doing and will do, with a step for each one at
 * it; a table for each talk going on between them. Plain studio things. It all folds away with them on travel.
 */
export function Furniture({ engine, snap, mats }: { engine: Engine; snap: SceneSnapshot; mats: Materials }) {
  const root = useRef<Group>(null);
  const ball = useRef<Mesh>(null);
  const steps = useRef<Group>(null);
  const shown = useRef(0);
  const rise = useRef(0);
  const areas = useMemo(() => engine.living.life.areas, [engine, snap.reach]);
  const floor = useMemo(() => penFloor(areas), [areas]);
  useEffect(() => {
    mats.layCarpet(Math.round(floor.w / TILE), Math.round(floor.d / TILE));
  }, [mats, floor]);
  // The app opens live pictures only for TVs in a room that is in view.
  const watching = snap.level === "room" ? snap.tvs.map((t) => t.id).join(",") : "";
  useEffect(() => {
    engine.screens?.watch(watching ? watching.split(",") : []);
  }, [engine, watching]);
  useEffect(() => () => engine.screens?.watch([]), [engine]);

  useFrame((_, delta) => {
    const g = root.current;
    if (!g) return;
    const shot = engine.arrivals.firstBus();
    const want = engine.level === "room" && !engine.arrivals.waitingForFirstCast && (!shot || shot.seconds >= FIRST_BUS_REVEAL) ? 1 : 0;
    // It pops up: a spring that goes a little past and settles. It folds away without the bounce.
    if (engine.reduced) { shown.current = want; rise.current = 0; }
    else if (want) { const dt = Math.min(delta, 0.05); rise.current += (121 * (1 - shown.current) - 12 * rise.current) * dt; shown.current += rise.current * dt; }
    else { rise.current = 0; shown.current += (0 - shown.current) * (1 - Math.exp(-delta * 9)); }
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
      const size = step.userData.size = (step.userData.size ?? 0) + ((at ? 1 : 0) - (step.userData.size ?? 0)) * k;
      if (at) {
        step.position.set(at.x, 0, at.z);
        step.userData.h = at.h;
      }
      const h = step.userData.h ?? 0.2;
      step.scale.setScalar(Math.max(0.0001, size));
      step.children[0]!.scale.y = h;
      step.children[1]!.position.y = h - 0.004;
      step.visible = size > 0.01;
    });
  });

  const { pad } = areas;
  let offset = 0;
  return (
    <group ref={root} visible={false}>
      {/* Flush with the floor and laid first, so the room's coloured shadows lie over the tiles as over the white. */}
      <mesh geometry={GEO.floor} material={mats.carpet} position={[floor.x, 0, floor.z]} scale={[floor.w, 1, floor.d]} renderOrder={-11} />
      <group position={[pad.x, 0, pad.z]} scale={[pad.r, 1, pad.r]}>
        <mesh geometry={PAD.base} material={mats.felt("#14b8b0")} castShadow />
        <mesh geometry={PAD.top} material={mats.felt("#c8f5f0")} position={[0, 0.07, 0]} />
      </group>
      <mesh ref={ball} geometry={GEO.sphere} material={mats.felt("#f2489b")} scale={BALL_R} castShadow>
        <mesh geometry={GEO.ring} material={mats.felt("#c42a78")} scale={0.985} />
      </mesh>

      <BeanBags engine={engine} mats={mats} />

      <group ref={steps}>
        {STEPS.map((i) => (
          <group key={i} visible={false} scale={0.0001}>
            <mesh geometry={STEP.box} material={mats.felt("#f7b52c")} castShadow />
            <mesh geometry={STEP.tread} material={mats.felt("#fff0c9")} />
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
