import { useFrame } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CapsuleGeometry, CylinderGeometry, ExtrudeGeometry, MeshBasicNodeMaterial, PlaneGeometry, Shape, TorusGeometry, Vector3 } from "three/webgpu";
import type { Group, Mesh } from "three/webgpu";
import { ROOM_PITCH } from "../../engine/constants.ts";
import type { Engine, SceneSnapshot } from "../../engine/engine.ts";
import type { Table } from "../../life/areas.ts";
import { BALL_R } from "../../life/ball.ts";
import { makeBoardTexture, rowAt } from "./boardTexture.ts";
import { GEO } from "./geometry.ts";
import type { Materials } from "./materials.ts";

const NEST = { rim: new TorusGeometry(0.4, 0.13, 18, 56).rotateX(Math.PI / 2), leg: new CapsuleGeometry(0.028, 0.56, 6, 12), prop: new CapsuleGeometry(0.024, 1.2, 6, 12), tray: new CapsuleGeometry(0.03, 0.7, 6, 12).rotateZ(Math.PI / 2), pen: new CapsuleGeometry(0.02, 0.12, 6, 10).rotateZ(Math.PI / 2) };
const STEP = { base: new CylinderGeometry(0.2, 0.22, 1, 40).translate(0, 0.5, 0), top: new CylinderGeometry(0.21, 0.21, 0.1, 40) };
const STEPS = [0, 1, 2, 3];
const PAD = { base: new CylinderGeometry(1, 1, 0.07, 56), top: new CylinderGeometry(0.8, 0.8, 0.02, 56) };
const LOOKS = ["#ff7a2f", "#21c26b", "#f2489b", "#8c5cf5", "#f7b52c", "#14b8b0", "#f0464f", "#4d6bfa"];
const v = new Vector3();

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

/** The board's frame: a rounded slab standing up, facing +z. */
function frame(w: number, h: number): ExtrudeGeometry {
  const shape = new Shape();
  const r = 0.13;
  const x = w / 2, y = h / 2;
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r);
  shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y);
  shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r);
  shape.quadraticCurveTo(-x, -y, -x + r, -y);
  return new ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 5, curveSegments: 10 }).translate(0, 0, -0.048);
}

/**
 * What the hatchlings live among at room level: a mat to play on with a ball and a springy pad, a nest to sleep
 * in, a whiteboard that lists what they are doing and will do, and a table for each talk going on between them.
 * It all folds away with them on travel.
 */
export function Furniture({ engine, snap, mats }: { engine: Engine; snap: SceneSnapshot; mats: Materials }) {
  const root = useRef<Group>(null);
  const ball = useRef<Mesh>(null);
  const steps = useRef<Group>(null);
  const shown = useRef(0);
  const drawn = useRef("");
  const areas = useMemo(() => engine.living.life.areas, [engine, snap.reach]);
  const geo = useMemo(() => ({
    mat: slab(areas.pen.rx + 0.2, areas.pen.rz + 0.16, 0.016),
    edge: slab(areas.pen.rx + 0.27, areas.pen.rz + 0.23, 0.008),
    frame: frame(areas.board.w + 0.12, areas.board.h + 0.12),
    face: new PlaneGeometry(areas.board.w, areas.board.h),
  }), [areas]);
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);
  const board = useMemo(() => {
    const drawing = makeBoardTexture();
    const face = new MeshBasicNodeMaterial({ transparent: true });
    return { drawing, face };
  }, []);
  useEffect(() => () => { board.drawing.dispose(); board.face.dispose(); }, [board]);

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

    // The list is drawn at the size it is seen, so it is as sharp as a page. Redrawn only when something changed.
    if (engine.camMoving || !g.visible) return;
    const a = areas.board;
    const left = v.set(a.x - a.w / 2, a.y, a.z).project(engine.camera).x;
    const right = v.set(a.x + a.w / 2, a.y, a.z).project(engine.camera).x;
    const w = Math.max(64, Math.round(((right - left) / 2) * engine.view.w * Math.min(2, engine.view.dpr)));
    const h = Math.round((w * a.h) / a.w);
    const key = `${w}|${snap.tip}|${snap.dark}|${snap.accent}|${JSON.stringify(snap.board)}`;
    if (key === drawn.current) return;
    drawn.current = key;
    const font = engine.roomEl ? getComputedStyle(engine.roomEl).fontFamily : "system-ui, sans-serif";
    board.drawing.draw(w, h, { rows: snap.board, hover: snap.tip, dark: snap.dark, accent: snap.accent, font });
    board.face.map = board.drawing.texture;
    board.face.needsUpdate = true;
    engine.touch(120);
  });

  const row = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.uv ? rowAt(1 - e.uv.y, snap.board.length) : -1);
  const move = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const i = row(e);
    engine.pointRow(i);
    if (engine.canvas) engine.canvas.style.cursor = i >= 0 ? "pointer" : "";
  };
  const leave = () => {
    engine.pointRow(-1);
    if (engine.canvas) engine.canvas.style.cursor = "";
  };
  const pick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const picked = snap.board[row(e)];
    if (picked && engine.level === "room") engine.onBoardPick?.(picked);
  };

  const { pen, nest, pad, board: at } = areas;
  const floor = -at.y / Math.cos(ROOM_PITCH);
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

      <group position={[nest.x, 0, nest.z]} scale={nest.r / 0.46}>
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

      <group position={[at.x, at.y, at.z]} rotation={[-ROOM_PITCH, 0, 0]}>
        <mesh geometry={geo.frame} material={mats.tint} castShadow />
        <mesh geometry={geo.face} material={board.face} position={[0, 0, 0.004]} onPointerMove={move} onPointerOut={leave} onClick={pick} />
        <mesh geometry={NEST.tray} material={mats.felt("#fff3dc")} position={[0, -at.h / 2 - 0.085, 0.03]} castShadow />
        <mesh geometry={NEST.pen} material={mats.tile("#f2489b")} position={[-0.12, -at.h / 2 - 0.04, 0.06]} />
        <mesh geometry={NEST.pen} material={mats.tile("#14b8b0")} position={[0.1, -at.h / 2 - 0.04, 0.06]} />
        {[-1, 1].map((s) => (
          <mesh key={s} geometry={NEST.leg} material={mats.matEdge} position={[s * at.w * 0.36, (floor - at.h / 2) / 2 - 0.02, -0.04]} rotation={[0, 0, s * 0.07]} scale={[1, (-at.h / 2 - floor + 0.08) / 0.616, 1]} castShadow />
        ))}
        <mesh geometry={NEST.prop} material={mats.matEdge} position={[0, floor / 2 + 0.16, -0.3]} rotation={[0.5, 0, 0]} castShadow />
      </group>
    </group>
  );
}
