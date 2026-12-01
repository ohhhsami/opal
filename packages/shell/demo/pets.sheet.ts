// One creature doing its moves, a row for each move and a column for each moment of it, so a whole move can be
// read at a glance. ?sheet=gumdrop names a sample, a species or a Monster; ?moves=wave,cheer picks the rows;
// ?frames=6 the columns; ?span=2 how many seconds a row covers; ?stage=4; ?turn=0.5 turns them.
import { CREATURE_MOVES } from "@egg/schema/creature";
import type { CreatureMove } from "@egg/schema/creature";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { AmbientLight, DirectionalLight, Mesh, OrthographicCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowNodeMaterial, VSMShadowMap, WebGPURenderer } from "three/webgpu";
import { makeMaterials } from "../src/scene/objects/materials.ts";
import { makeCreature } from "../src/scene/objects/pets/creature.ts";
import { SAMPLES } from "./creatures/index.ts";

const q = new URLSearchParams(location.search);
const name = q.get("sheet") ?? "gumdrop";
const what = SAMPLES.find((s) => s.doc.id === name)?.doc ?? name;
const moves = (q.get("moves")?.split(",") ?? [...CREATURE_MOVES]) as CreatureMove[];
const frames = Number(q.get("frames") ?? 6);
const span = Number(q.get("span") ?? 2.2);
const stage = Number(q.get("stage") ?? 2);
const turn = Number(q.get("turn") ?? -0.3);

const canvas = document.getElementById("c") as HTMLCanvasElement;
const renderer = new WebGPURenderer({ canvas, antialias: true });
await renderer.init();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = VSMShadowMap;
renderer.setClearColor(0xffffff, 1);
const scene = new Scene();
scene.environment = new PMREMGenerator(renderer as never).fromScene(new RoomEnvironment() as never, 0.04).texture;
scene.environmentIntensity = 0.3;
const key = new DirectionalLight(0xffffff, 0.52 * Math.PI);
key.position.set(-3.5, 12, 6.5);
key.castShadow = true;
key.shadow.mapSize.set(4096, 4096);
Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
key.shadow.radius = 6;
key.shadow.bias = -0.0004;
scene.add(key, new AmbientLight(0xfff4e6, 0.34 * Math.PI));
const floorMat = new ShadowNodeMaterial({ transparent: true, opacity: 0.4 });
floorMat.color.set("#ff9a4d");
const floor = new Mesh(new PlaneGeometry(60, 60), floorMat);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const mats = makeMaterials();
const gapX = 1.25;
const gapZ = 1.75;
const started = performance.now();
moves.forEach((move, row) => {
  for (let col = 0; col < frames; col++) {
    const c = makeCreature(what, stage, mats);
    c.group.position.set((col - (frames - 1) / 2) * gapX, 0, (row - (moves.length - 1) / 2) * gapZ);
    c.group.rotation.y = turn;
    scene.add(c.group);
    // Run up to its moment at thirty frames a second, as it would have got there.
    const until = 0.9 + (col / frames) * span;
    c.play(move);
    for (let t = 0; t <= until; t += 1 / 30) c.tick(t, { busy: false, hover: false, still: false });
  }
});
(globalThis as { sculptMs?: number }).sculptMs = performance.now() - started;

// Seen from the front and a little above, every row the same size.
const camera = new OrthographicCamera();
const fit = () => {
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  const wide = (frames * gapX) / 2 + 0.2;
  const tall = wide * (innerHeight / innerWidth);
  Object.assign(camera, { left: -wide, right: wide, top: tall, bottom: -tall, near: 0.1, far: 100 });
  camera.position.set(0, 14, 24);
  camera.lookAt(0, 0.25, 0);
  camera.updateProjectionMatrix();
};
addEventListener("resize", fit);
fit();
await renderer.compileAsync(scene, camera);
renderer.render(scene, camera);
renderer.setAnimationLoop(() => renderer.render(scene, camera));
document.title = "ready";
