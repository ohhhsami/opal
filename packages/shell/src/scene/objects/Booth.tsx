// A phone booth for one hatchling writing through a chat channel, or being written to (plan/30-reaching-others.md,
// "In the room"). It stands right of the pen, the hatchling inside with the receiver at its ear. On its roof a sign
// shows the channel's icon and who is at the other end; on its left, toward the pen, a bubble shows the latest
// line, then goes.
import { useFrame } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CapsuleGeometry, DoubleSide, MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, PlaneGeometry, SphereGeometry } from "three/webgpu";
import type { Group, Mesh } from "three/webgpu";
import { ROOM_PITCH } from "../../engine/constants.ts";
import type { Engine } from "../../engine/engine.ts";
import type { BoothPlace } from "../../engine/room-fill.ts";
import { BOOTH } from "../../life/layout.ts";
import { BUBBLE, canvasTexture, drawBubble, drawSign, SIGN } from "./boothTexture.ts";
import type { Materials } from "./materials.ts";
import { rounded } from "./roundedBlock.ts";

const POST = 0.028;
const SIGN_W = 0.56;
const BUBBLE_W = 1.0;
/** How long a line stays in its bubble: a little longer for a longer line. */
const holdFor = (text: string) => Math.min(9, 4.5 + text.length * 0.035);

const GEO = {
  base: rounded(BOOTH.w + 0.06, BOOTH.d + 0.06, 0.08, 0.05).rotateX(Math.PI / 2).translate(0, 0.025, 0),
  post: new CapsuleGeometry(POST, BOOTH.h - POST * 2, 6, 12).translate(0, BOOTH.h / 2, 0),
  roof: rounded(BOOTH.w + 0.12, BOOTH.d + 0.12, 0.09, 0.09).rotateX(Math.PI / 2),
  // A pane for each face, and a rail along its foot and its head. Glints are thin slants of light on the glass.
  pane: { w: new PlaneGeometry(BOOTH.w - POST * 2, BOOTH.h - 0.1), d: new PlaneGeometry(BOOTH.d - POST * 2, BOOTH.h - 0.1) },
  rail: { w: new CapsuleGeometry(POST * 0.8, BOOTH.w - POST * 4, 6, 10).rotateZ(Math.PI / 2), d: new CapsuleGeometry(POST * 0.8, BOOTH.d - POST * 4, 6, 10).rotateZ(Math.PI / 2) },
  glint: new PlaneGeometry(0.035, BOOTH.h * 0.55),
  thin: new PlaneGeometry(0.014, BOOTH.h * 0.4),
  unit: rounded(0.13, 0.17, 0.04, 0.05),
  lamp: new SphereGeometry(0.05, 20, 14),
  sign: new PlaneGeometry(SIGN_W, (SIGN_W * SIGN.h) / SIGN.w),
  bubble: new PlaneGeometry(BUBBLE_W, (BUBBLE_W * BUBBLE.h) / BUBBLE.w).translate(-BUBBLE_W / 2, 0, 0),
};

export function Booth({ place, engine, mats }: { place: BoothPlace; engine: Engine; mats: Materials }) {
  const root = useRef<Group>(null);
  const bubbleRef = useRef<Mesh>(null);
  const grown = useRef(0);
  /** The bubble: when its line came, how long it holds, and how far it is shown now. */
  const said = useRef({ at: "", t0: -1, hold: 0, shown: 0 });
  const looks = useMemo(() => {
    const sign = canvasTexture(SIGN.w, SIGN.h);
    const bubble = canvasTexture(BUBBLE.w, BUBBLE.h);
    const face = (map: typeof sign.texture) => {
      const m = new MeshBasicNodeMaterial({ map, transparent: true, depthWrite: false });
      m.toneMapped = false;
      return m;
    };
    // Glass: clear with a breath of lilac and a lacquer of light on it, so the hatchling inside is seen through it
    // and the panes still read as panes. The glints are what the eye takes for glass from across the room.
    const glass = new MeshPhysicalNodeMaterial({ roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, specularIntensity: 1, ior: 1.5, transparent: true, opacity: 0.32, side: DoubleSide, depthWrite: false });
    glass.color.set("#ebe4ff");
    const glint = new MeshBasicNodeMaterial({ transparent: true, opacity: 0.7, depthWrite: false, side: DoubleSide });
    glint.color.set("#ffffff");
    return { sign, bubble, signFace: face(sign.texture), bubbleFace: face(bubble.texture), glass, glint };
  }, []);
  useEffect(() => () => {
    for (const t of [looks.sign.texture, looks.bubble.texture]) t.dispose();
    for (const m of [looks.signFace, looks.bubbleFace, looks.glass, looks.glint]) m.dispose();
  }, [looks]);

  const font = () => (engine.roomEl ? getComputedStyle(engine.roomEl).fontFamily : "system-ui, sans-serif");
  const call = place.call;
  useEffect(() => {
    if (!call) return;
    let live = true;
    void drawSign(looks.sign.ctx, call, font()).then(() => { if (live) { looks.sign.texture.needsUpdate = true; engine.touch(200); } });
    return () => { live = false; };
  }, [call?.icon, call?.tint, call?.name, call?.picture, call?.dir]);
  useEffect(() => {
    if (!call?.text) return;
    drawBubble(looks.bubble.ctx, call, font());
    looks.bubble.texture.needsUpdate = true;
    said.current = { ...said.current, at: call.at, t0: -1, hold: holdFor(call.text) };
    engine.touch(300);
  }, [call?.at, call?.text]);

  useFrame(({ clock }, delta) => {
    const g = root.current;
    if (!g) return;
    const k = engine.reduced ? 1 : 1 - Math.exp(-delta * 7);
    grown.current += (1 - grown.current) * k;
    g.scale.setScalar(Math.max(0.0001, grown.current));
    g.position.x += (place.x - g.position.x) * k;
    if (grown.current < 0.995 || Math.abs(place.x - g.position.x) > 0.002) engine.touch(120);
    // The bubble pops up with each new line, holds a few seconds, and goes.
    const b = said.current;
    if (b.at && b.t0 < 0) b.t0 = clock.elapsedTime;
    const age = b.t0 < 0 ? Infinity : clock.elapsedTime - b.t0;
    const want = age < b.hold ? 1 : 0;
    b.shown += (want - b.shown) * (engine.reduced ? 1 : 1 - Math.exp(-delta * (want ? 12 : 6)));
    const bubble = bubbleRef.current;
    if (bubble) {
      const pop = want ? 1 + Math.sin(Math.min(1, b.shown) * Math.PI) * 0.08 : 1;
      bubble.scale.setScalar(Math.max(0.0001, b.shown * pop));
      bubble.visible = b.shown > 0.01;
    }
    if (b.shown > 0.005 && b.shown < 0.995) engine.touch(120);
    else if (want) engine.touch(Math.max(60, (b.hold - age) * 1000));
  });

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    engine.hover(place.id);
  };
  const out = () => {
    if (engine.living.hover === place.id) engine.hover(null);
  };

  const red = mats.tile("#ff5a5f");
  const half = { w: BOOTH.w / 2 - POST, d: BOOTH.d / 2 - POST };
  return (
    <group ref={root} position={[place.x, 0, place.z]} scale={0.0001} onPointerOver={over} onPointerOut={out}>
      <mesh geometry={GEO.base} material={mats.felt("#fff3dc")} receiveShadow castShadow />
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => <mesh key={`${sx}${sz}`} geometry={GEO.post} material={red} position={[sx! * half.w, 0.05, sz! * half.d]} castShadow />)}
      {/* Four panes of glass: back, front, and the two sides, each framed by a rail at its foot and its head. */}
      {([["w", 0, -half.d, 0], ["w", 0, half.d, 0], ["d", -half.w, 0, Math.PI / 2], ["d", half.w, 0, Math.PI / 2]] as const).map(([size, x, z, turn], i) => (
        <group key={i} position={[x, 0.05, z]} rotation={[0, turn, 0]}>
          <mesh geometry={GEO.pane[size]} material={looks.glass} position={[0, BOOTH.h / 2, 0]} renderOrder={2} />
          <mesh geometry={GEO.rail[size]} material={red} position={[0, 0.06, 0]} castShadow />
          <mesh geometry={GEO.rail[size]} material={red} position={[0, BOOTH.h - 0.04, 0]} castShadow />
          {i === 1 && <>
            <mesh geometry={GEO.glint} material={looks.glint} position={[-0.09, BOOTH.h * 0.56, 0.004]} rotation={[0, 0, 0.42]} renderOrder={3} />
            <mesh geometry={GEO.thin} material={looks.glint} position={[-0.01, BOOTH.h * 0.6, 0.004]} rotation={[0, 0, 0.42]} renderOrder={3} />
          </>}
          {i === 3 && <mesh geometry={GEO.glint} material={looks.glint} position={[0.04, BOOTH.h * 0.5, 0.004]} rotation={[0, 0, 0.42]} renderOrder={3} />}
        </group>
      ))}
      <mesh geometry={GEO.unit} material={mats.tile("#3d6bff")} position={[half.w * 0.55, 0.62, -half.d + 0.04]} castShadow />
      <mesh geometry={GEO.roof} material={red} position={[0, 0.05 + BOOTH.h + 0.045, 0]} castShadow receiveShadow />
      <mesh geometry={GEO.lamp} material={mats.tile("#f7b52c")} position={[0, 0.05 + BOOTH.h + 0.12, 0]} castShadow />
      {call && (
        <group position={[0, 0.05 + BOOTH.h + 0.36, 0.05]} rotation={[-ROOM_PITCH, 0, 0]}>
          <mesh geometry={GEO.sign} material={looks.signFace} renderOrder={5} />
        </group>
      )}
      <group position={[-BOOTH.w / 2 - 0.02, 0.7, 0.12]} rotation={[-ROOM_PITCH, 0, 0]}>
        <mesh ref={bubbleRef} geometry={GEO.bubble} material={looks.bubbleFace} visible={false} scale={0.0001} renderOrder={6} />
      </group>
    </group>
  );
}
