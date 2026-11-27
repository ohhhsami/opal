// One whiteboard on its easel. The room has as many as its work needs (plan/22-room-life.md, "When the room
// fills up"): each glides to the place the layout gives it, pops up when it is summoned, and draws its own lines.
import { useFrame } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CapsuleGeometry, ExtrudeGeometry, MeshBasicNodeMaterial, PlaneGeometry, Shape, Vector3 } from "three/webgpu";
import type { Group } from "three/webgpu";
import { ROOM_PITCH } from "../../engine/constants.ts";
import type { Engine, SceneSnapshot } from "../../engine/engine.ts";
import type { BoardRow } from "../../types.ts";
import { makeBoardTexture, rowAt } from "./boardTexture.ts";
import type { Materials } from "./materials.ts";

const PARTS = { leg: new CapsuleGeometry(0.028, 0.56, 6, 12), prop: new CapsuleGeometry(0.024, 1.2, 6, 12), tray: new CapsuleGeometry(0.03, 0.7, 6, 12).rotateZ(Math.PI / 2), pen: new CapsuleGeometry(0.02, 0.12, 6, 10).rotateZ(Math.PI / 2) };
const v = new Vector3();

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
 * Board `index`, holding `rows`. `offset` is how many lines the boards before it hold: the line pointed at is
 * counted through all the boards, so this one's own lines start there.
 */
export function Board({ engine, snap, mats, index, rows, offset }: { engine: Engine; snap: SceneSnapshot; mats: Materials; index: number; rows: BoardRow[]; offset: number }) {
  const root = useRef<Group>(null);
  const grown = useRef(index === 0 ? 1 : 0);
  const drawn = useRef("");
  const size = engine.living.life.layout.boards[index] ?? engine.living.life.areas.board;
  const w = size.w, h = size.h;
  const geo = useMemo(() => ({ frame: frame(w + 0.12, h + 0.12), face: new PlaneGeometry(w, h) }), [w, h]);
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);
  const board = useMemo(() => ({ drawing: makeBoardTexture(), face: new MeshBasicNodeMaterial({ transparent: true }) }), []);
  useEffect(() => () => { board.drawing.dispose(); board.face.dispose(); }, [board]);
  const hover = snap.tip >= offset && snap.tip < offset + rows.length ? snap.tip - offset : -1;

  useFrame((_, delta) => {
    const g = root.current;
    const at = engine.living.life.layout.boards[index];
    if (!g || !at) return;
    const k = engine.reduced ? 1 : 1 - Math.exp(-delta * 7);
    grown.current += (1 - grown.current) * k;
    // It glides to its place when the room is laid out again, and a new one pops up.
    const moving = g.position.distanceTo(v.set(at.x, at.y, at.z)) > 0.002 || grown.current < 0.995;
    if (g.userData.placed) g.position.lerp(v, k);
    else { g.position.copy(v); g.userData.placed = true; }
    g.scale.setScalar(Math.max(0.0001, grown.current));
    if (moving) { engine.touch(120); return; }

    // The list is drawn at the size it is seen, so it is as sharp as a page. Redrawn only when something changed.
    if (engine.camMoving || engine.level !== "room") return;
    const left = v.set(at.x - at.w / 2, at.y, at.z).project(engine.camera).x;
    const right = v.set(at.x + at.w / 2, at.y, at.z).project(engine.camera).x;
    const px = Math.max(64, Math.round(((right - left) / 2) * engine.view.w * Math.min(2, engine.view.dpr)));
    const py = Math.round((px * at.h) / at.w);
    const key = `${px}|${hover}|${snap.dark}|${snap.accent}|${JSON.stringify(rows)}`;
    if (key === drawn.current) return;
    drawn.current = key;
    const font = engine.roomEl ? getComputedStyle(engine.roomEl).fontFamily : "system-ui, sans-serif";
    board.drawing.draw(px, py, { rows, hover, dark: snap.dark, accent: snap.accent, font });
    board.face.map = board.drawing.texture;
    board.face.needsUpdate = true;
    engine.touch(120);
  });

  const row = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.uv ? rowAt(1 - e.uv.y, rows.length) : -1);
  const move = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const i = row(e);
    engine.pointRow(i >= 0 ? offset + i : -1);
    if (engine.canvas) engine.canvas.style.cursor = i >= 0 ? "pointer" : "";
  };
  const leave = () => {
    engine.pointRow(-1);
    if (engine.canvas) engine.canvas.style.cursor = "";
  };
  const pick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const picked = rows[row(e)];
    if (picked && engine.level === "room") engine.onBoardPick?.(picked);
  };

  const floor = -size.y / Math.cos(ROOM_PITCH);
  return (
    <group ref={root} scale={index === 0 ? 1 : 0.0001}>
      <group rotation={[-ROOM_PITCH, 0, 0]}>
        <mesh geometry={geo.frame} material={mats.tint} castShadow />
        <mesh geometry={geo.face} material={board.face} position={[0, 0, 0.004]} onPointerMove={move} onPointerOut={leave} onClick={pick} />
        <mesh geometry={PARTS.tray} material={mats.felt("#fff3dc")} position={[0, -h / 2 - 0.085, 0.03]} castShadow />
        <mesh geometry={PARTS.pen} material={mats.tile("#f2489b")} position={[-0.12, -h / 2 - 0.04, 0.06]} />
        <mesh geometry={PARTS.pen} material={mats.tile("#14b8b0")} position={[0.1, -h / 2 - 0.04, 0.06]} />
        {[-1, 1].map((s) => (
          <mesh key={s} geometry={PARTS.leg} material={mats.matEdge} position={[s * w * 0.36, (floor - h / 2) / 2 - 0.02, -0.04]} rotation={[0, 0, s * 0.07]} scale={[1, (-h / 2 - floor + 0.08) / 0.616, 1]} castShadow />
        ))}
        <mesh geometry={PARTS.prop} material={mats.matEdge} position={[0, floor / 2 + 0.16, -0.3]} rotation={[0.5, 0, 0]} castShadow />
      </group>
    </group>
  );
}
