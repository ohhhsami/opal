// One creature on a turntable in the room's light (plan/37-creatures.md): what a person looks at while a
// hatchling makes them a creature. No framework: given a canvas, it draws; drag turns the creature; `dispose`
// gives everything back. The Egg app and the world page both mount it.
import type { CreatureDoc, CreatureMove, CreatureRef } from "@egg/schema/creature";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { AmbientLight, CircleGeometry, DirectionalLight, Group, Mesh, PerspectiveCamera, PMREMGenerator, Scene, ShadowNodeMaterial, VSMShadowMap, WebGPURenderer } from "three/webgpu";
import type { Look } from "./scene/objects/looks/look.ts";
import { makeMaterials } from "./scene/objects/materials.ts";
import { makeCreature } from "./scene/objects/pets/creature.ts";
import type { Made } from "./scene/objects/pets/creature.ts";
import { dropCreature } from "./scene/objects/pets/packs.ts";

/**
 * `stage` is how grown it is shown, 1 to 4 (4 when left out). `accent` is the egg's colour, for the floor's
 * shadow and a collar. `spin` is how fast it turns by itself, in radians a second (0 stands still).
 * `still` shows no motion at all, for someone who has asked for less. `webgl` holds the renderer to WebGL 2.
 */
export type CreatureStageOpts = { stage?: number; accent?: string; spin?: number; still?: boolean; webgl?: boolean };

export const ROOM_ACTIVITIES = {
  Write: { working: true },
  Play: { gaming: true },
  Call: { call: 1 },
  Speak: { talk: 1 },
  Listen: { talk: 0 },
} as const;
export type RoomActivity = keyof typeof ROOM_ACTIVITIES;

export type CreatureStage = {
  /** Resolves once the renderer is up and the first creature is drawn. */
  ready: Promise<void>;
  /** Shows this creature, in this look (felt when left out). A document given here is this stage's to drop. */
  set(creature: CreatureRef | CreatureDoc, look?: Look): void;
  /** Change the studio light in place while a move is playing. */
  setDark(dark: boolean): void;
  /** Plays a move until another is asked for. `null` is standing. */
  play(move: CreatureMove | null): void;
  room(activity: RoomActivity): void;
  /** Turns it to face this way, in radians: 0 is toward the viewer. */
  face(angle: number): void;
  /** What is on it now, for a test or a caller that wants to reach the creature itself. */
  creature(): Made | null;
  dispose(): void;
};

export function mountCreatureStage(canvas: HTMLCanvasElement, opts: CreatureStageOpts = {}): CreatureStage {
  const stage = opts.stage ?? 4;
  const renderer = new WebGPURenderer({ canvas, antialias: true, alpha: true, forceWebGL: opts.webgl ?? false });
  const scene = new Scene();
  const camera = new PerspectiveCamera(24, 1, 0.1, 50);
  const mats = makeMaterials();
  if (opts.accent) mats.setAccent(opts.accent);
  const table = new Group();
  scene.add(table);

  // The room's light: its soft surround, a key from above the left shoulder, warm fill.
  const key = new DirectionalLight(0xffffff, 0.52 * Math.PI);
  key.position.set(-3.5, 12, 6.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 1, far: 40 });
  key.shadow.radius = 10;
  key.shadow.bias = -0.0004;
  scene.add(key, new AmbientLight(0xfff4e6, 0.34 * Math.PI));
  const floorMat = new ShadowNodeMaterial({ transparent: true, opacity: 0.4 });
  floorMat.color.set(opts.accent ?? "#ff9a4d");
  const floorGeo = new CircleGeometry(3, 48);
  const floor = new Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  let pmrem: PMREMGenerator | null = null;
  let shown: Made | null = null;
  let mine: CreatureDoc | null = null;
  let wanted: { creature: CreatureRef | CreatureDoc; look?: Look } | null = null;
  let move: CreatureMove | null = "stand";
  let activity: RoomActivity | null = null;
  let turn = -0.35;
  let up = false;
  let gone = false;
  let drag: { id: number; x: number; turn: number } | null = null;
  let last = 0;
  let aim = 0.36;

  const fit = () => {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };

  const build = () => {
    if (!up || !wanted) return;
    const before = shown;
    const old = mine;
    shown = makeCreature(wanted.creature, stage, mats, { look: wanted.look });
    mine = typeof wanted.creature === "string" ? null : wanted.creature;
    wanted = null;
    if (before) table.remove(before.group);
    if (old && old !== mine) dropCreature(old);
    table.add(shown.group);
    shown.play(move);
  };

  const frame = (now: number) => {
    if (gone) return;
    const t = now / 1000;
    const dt = Math.min(0.1, Math.max(0, t - last));
    last = t;
    if (!drag && opts.spin && !opts.still) turn += opts.spin * dt;
    table.rotation.y = turn;
    let lift = 0;
    if (shown) lift = shown.tick(t, { busy: false, hover: false, still: !!opts.still, ...(activity && { down: true, ...ROOM_ACTIVITIES[activity] }) });
    // The camera stays on its middle, and goes up with one that leaves the floor.
    const h = shown?.height ?? 0.8;
    aim += (h * 0.5 + lift * 0.75 - aim) * Math.min(1, dt * 5);
    const far = 2.1 + h * 2.2;
    camera.position.set(0, aim + far * 0.2, far);
    camera.lookAt(0, aim, 0);
    renderer.render(scene, camera);
  };

  const down = (e: PointerEvent) => {
    drag = { id: e.pointerId, x: e.clientX, turn };
    canvas.setPointerCapture(e.pointerId);
  };
  const dragged = (e: PointerEvent) => {
    if (drag && e.pointerId === drag.id) turn = drag.turn + ((e.clientX - drag.x) / Math.max(1, canvas.clientWidth)) * Math.PI * 2;
  };
  const let_go = (e: PointerEvent) => {
    if (drag && e.pointerId === drag.id) drag = null;
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", dragged);
  canvas.addEventListener("pointerup", let_go);
  canvas.addEventListener("pointercancel", let_go);
  const touch = canvas.style.touchAction;
  const cursor = canvas.style.cursor;
  canvas.style.touchAction = "pan-y";
  canvas.style.cursor = "grab";
  const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
  watch?.observe(canvas);

  const ready = renderer.init().then(async () => {
    if (gone) return;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = VSMShadowMap;
    renderer.setClearColor(0xffffff, 0);
    pmrem = new PMREMGenerator(renderer as never);
    scene.environment = pmrem.fromScene(new RoomEnvironment() as never, 0.04).texture;
    scene.environmentIntensity = 0.3;
    fit();
    up = true;
    build();
    await renderer.compileAsync(scene, camera);
    if (!gone) renderer.setAnimationLoop(frame);
  });

  return {
    ready,
    set(creature, look) {
      wanted = { creature, look };
      build();
    },
    setDark(dark) {
      scene.userData.creatureNight = dark;
      mats.setDark(dark);
      floorMat.color.set(dark ? "#0b0a16" : opts.accent ?? "#ff9a4d");
    },
    room(next) {
      activity = next;
      move = null;
      shown?.play(null);
    },
    play(next) {
      activity = null;
      move = next ?? "stand";
      shown?.play(move);
    },
    face(angle) {
      turn = angle;
    },
    creature: () => shown,
    dispose() {
      if (gone) return;
      gone = true;
      renderer.setAnimationLoop(null);
      watch?.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", dragged);
      canvas.removeEventListener("pointerup", let_go);
      canvas.removeEventListener("pointercancel", let_go);
      canvas.style.touchAction = touch;
      canvas.style.cursor = cursor;
      if (shown) table.remove(shown.group);
      if (mine) dropCreature(mine);
      shown = null;
      mine = null;
      scene.environment?.dispose();
      scene.environment = null;
      pmrem?.dispose();
      key.shadow.map?.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      mats.dispose();
      renderer.dispose();
    },
  };
}
