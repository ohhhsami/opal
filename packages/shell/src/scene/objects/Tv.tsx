// A TV and console for one hatchling whose computer in the cloud is at work (plan/22-room-life.md, "TV and
// console"). It stands behind the pen on a low cabinet, facing you, and its screen is that computer's own desktop,
// live, copied small a few times a second. Without a live picture it shows a quiet one in the room's colour.
import { useFrame } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CanvasTexture, CapsuleGeometry, ExtrudeGeometry, MeshBasicNodeMaterial, Shape, ShapeGeometry, SphereGeometry, SRGBColorSpace } from "three/webgpu";
import type { Group } from "three/webgpu";
import { ROOM_PITCH } from "../../engine/constants.ts";
import type { Engine } from "../../engine/engine.ts";
import type { TvPlace } from "../../engine/room-fill.ts";
import { TV } from "../../life/layout.ts";
import type { Materials } from "./materials.ts";

/** The picture's size, and how often it is copied: small and a few times a second is plenty for a TV across the room. */
const PICTURE = { w: 320, h: 200, every: 0.16 };
const LIFT = 0.55;
/** A chunky toy TV: a deep lacquered case, a bezel, and the screen set into it, like the room's other objects. */
const CASE = { w: TV.w + 0.1, h: TV.h + 0.1, d: 0.22 };
const SCREEN = { w: TV.w - 0.04, h: TV.h - 0.05 };
/** How high the TV's middle stands: up on its feet, so the console in front never covers the screen. */
const TOP = LIFT + 0.1 + CASE.h / 2;

function outline(w: number, h: number, r: number): Shape {
  const s = new Shape();
  const x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r);
  s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r);
  s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

/** A soft rounded block: `bevel` is how round its edges are, so it reads as a solid thing from the front. */
function rounded(w: number, h: number, r: number, depth: number, bevel = 0.014): ExtrudeGeometry {
  return new ExtrudeGeometry(outline(w - bevel * 2, h - bevel * 2, Math.max(0.005, r - bevel)), { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 6, curveSegments: 10 }).translate(0, 0, -depth / 2);
}

/** The screen: rounded at the corners like the glass of an old set, with the picture filling it. */
function glass(w: number, h: number, r: number): ShapeGeometry {
  const g = new ShapeGeometry(outline(w, h, r), 10);
  const pos = g.attributes.position!;
  const uv = g.attributes.uv!;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  uv.needsUpdate = true;
  return g;
}

const GEO = {
  body: rounded(CASE.w, CASE.h, 0.1, CASE.d - 0.08, 0.04),
  bezel: rounded(SCREEN.w + 0.05, SCREEN.h + 0.05, 0.06, 0.02, 0.012),
  screen: glass(SCREEN.w, SCREEN.h, 0.045),
  foot: new CapsuleGeometry(0.03, 0.04, 6, 12),
  knob: new SphereGeometry(0.022, 16, 12),
  tip: new SphereGeometry(0.03, 16, 12),
  cabinet: rounded(TV.w + 0.12, LIFT - 0.05, 0.05, 0.3).rotateX(0).translate(0, (LIFT - 0.05) / 2 + 0.02, 0),
  console: rounded(0.26, 0.07, 0.03, 0.16),
  light: new CapsuleGeometry(0.008, 0.03, 4, 8).rotateZ(Math.PI / 2),
  ear: new CapsuleGeometry(0.014, 0.2, 6, 10),
};

/** A picture to show while there is no live one: the room's colour, and a soft band of light going over it. */
function idle(ctx: CanvasRenderingContext2D, accent: string, t: number): void {
  const { w, h } = PICTURE;
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(1, accent);
  ctx.globalAlpha = 1;
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const x = ((t * 0.35) % 1.6 - 0.3) * w;
  const band = ctx.createLinearGradient(x - 60, 0, x + 60, 0);
  band.addColorStop(0, "rgba(255,255,255,0)");
  band.addColorStop(0.5, "rgba(255,255,255,0.55)");
  band.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, w, h);
}

/** The live picture, filling the screen and cut to fit. */
function live(ctx: CanvasRenderingContext2D, from: HTMLCanvasElement): void {
  const { w, h } = PICTURE;
  const k = Math.max(w / from.width, h / from.height);
  const dw = from.width * k, dh = from.height * k;
  ctx.drawImage(from, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

export function Tv({ place, engine, mats, accent }: { place: TvPlace; engine: Engine; mats: Materials; accent: string }) {
  const root = useRef<Group>(null);
  const grown = useRef(0);
  const since = useRef(0);
  const picture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = PICTURE.w;
    canvas.height = PICTURE.h;
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const face = new MeshBasicNodeMaterial({ map: texture });
    return { canvas, ctx: canvas.getContext("2d")!, texture, face };
  }, []);
  useEffect(() => () => { picture.texture.dispose(); picture.face.dispose(); }, [picture]);

  useFrame(({ clock }, delta) => {
    const g = root.current;
    if (!g) return;
    const k = engine.reduced ? 1 : 1 - Math.exp(-delta * 7);
    grown.current += (1 - grown.current) * k;
    g.scale.setScalar(Math.max(0.0001, grown.current));
    g.position.x += (place.x - g.position.x) * k;
    if (grown.current < 0.995 || Math.abs(place.x - g.position.x) > 0.002) engine.touch(120);
    // Drawn only while the room is in view, a few times a second.
    if (engine.level !== "room" || document.hidden) return;
    since.current += delta;
    if (since.current < PICTURE.every) return;
    since.current = 0;
    const from = engine.screens?.canvas(place.id);
    if (from && from.width > 0 && from.height > 0) live(picture.ctx, from);
    else idle(picture.ctx, accent, clock.elapsedTime);
    picture.texture.needsUpdate = true;
    engine.touch(PICTURE.every * 1000 + 60);
  });

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    engine.hover(place.id);
    if (engine.canvas) engine.canvas.style.cursor = "pointer";
  };
  const out = () => {
    if (engine.living.hover === place.id) engine.hover(null);
    if (engine.canvas) engine.canvas.style.cursor = "";
  };
  const pick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (engine.level !== "room") return;
    if (engine.onScreenPick) engine.onScreenPick(place.id);
    else engine.onPick?.(place.id);
  };

  return (
    <group ref={root} position={[place.x, 0, place.z]} scale={0.0001} onPointerOver={over} onPointerOut={out} onClick={pick}>
      <mesh geometry={GEO.cabinet} material={mats.felt("#fff3dc")} castShadow receiveShadow />
      <mesh geometry={GEO.console} material={mats.tile("#8c5cf5")} position={[0, LIFT + 0.04, 0.12]} castShadow />
      <mesh geometry={GEO.light} material={mats.tile("#21c26b")} position={[0.08, LIFT + 0.04, 0.215]} />
      <group position={[0, TOP, -0.04]} rotation={[-ROOM_PITCH, 0, 0]}>
        {[-1, 1].map((s) => <mesh key={`f${s}`} geometry={GEO.foot} material={mats.tile("#0f9e97")} position={[s * CASE.w * 0.3, -CASE.h / 2 - 0.03, 0]} castShadow />)}
        <mesh geometry={GEO.body} material={mats.tile("#14b8b0")} castShadow receiveShadow />
        <mesh geometry={GEO.bezel} material={mats.tile("#23305e")} position={[0, 0, CASE.d / 2 - 0.005]} />
        <mesh geometry={GEO.screen} material={picture.face} position={[0, 0, CASE.d / 2 + 0.018]} />
        {[["#f2489b", -0.06], ["#f7b52c", 0.06]].map(([c, x]) => <mesh key={c as string} geometry={GEO.knob} material={mats.tile(c as string)} position={[CASE.w / 2 - 0.09 + (x as number) * 0.6, -CASE.h / 2 + 0.035, CASE.d / 2]} />)}
        {[-1, 1].map((s) => (
          <group key={s} position={[s * 0.06, CASE.h / 2 + 0.01, -0.02]} rotation={[0, 0, -s * 0.45]}>
            <mesh geometry={GEO.ear} material={mats.tile("#0f9e97")} position={[0, 0.11, 0]} castShadow />
            <mesh geometry={GEO.tip} material={mats.tile("#f2489b")} position={[0, 0.235, 0]} castShadow />
          </group>
        ))}
      </group>
    </group>
  );
}
