// Every species at every stage, close up. ?species=puppy shows one; ?turn=0.6 turns them; ?busy, ?hover and ?work set
// the mood; ?pace=0.5 walks them on the spot, or flies those
// with wings, and ?bank=2 turns them as they fly.
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { AmbientLight, DirectionalLight, Mesh, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowNodeMaterial, VSMShadowMap, WebGPURenderer } from "three/webgpu";
import { makeMaterials } from "../src/scene/objects/materials.ts";
import { makePet } from "../src/scene/objects/pets/pet.ts";
import type { Pet } from "../src/scene/objects/pets/pet.ts";
import { SPECIES } from "../src/types.ts";
import type { Species } from "../src/types.ts";

const q = new URLSearchParams(location.search);
const only = q.get("species")?.split(",") as Species[] | undefined;
const turn = Number(q.get("turn") ?? 0);
// ?strip=6 shows one species six times over, each a moment further on: a walk or a round at the board, frame by frame.
const strip = Number(q.get("strip") ?? 0);
const species = strip && only ? Array.from({ length: strip }, () => only[0]!) : (only ?? [...SPECIES]);
const stages = q.get("stage") ? [Number(q.get("stage"))] : [1, 2, 3, 4];

const canvas = document.getElementById("c") as HTMLCanvasElement;
const renderer = new WebGPURenderer({ canvas, antialias: true });
await renderer.init();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = VSMShadowMap;
renderer.setClearColor(0xffffff, 1);

const scene = new Scene();
const pmrem = new PMREMGenerator(renderer as never);
scene.environment = pmrem.fromScene(new RoomEnvironment() as never, 0.04).texture;
scene.environmentIntensity = 0.3;
const key = new DirectionalLight(0xffffff, 0.52 * Math.PI);
key.position.set(-3.5, 12, 6.5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 });
key.shadow.radius = 12;
key.shadow.bias = -0.0004;
scene.add(key, new AmbientLight(0xfff4e6, 0.34 * Math.PI));
const floorMat = new ShadowNodeMaterial({ transparent: true, opacity: 0.4 });
floorMat.color.set("#ff9a4d");
const floor = new Mesh(new PlaneGeometry(60, 60), floorMat);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const mats = makeMaterials();
mats.setAccent(q.get("accent") ?? "#f2a93b");
const pets: Pet[] = [];
const gapX = 1.05;
const gapZ = 1.5;
species.forEach((s, col) => stages.forEach((stage, row) => {
  const pet = makePet(s, stage, mats, strip ? 0 : col * 1.7 + row * 0.9);
  pet.group.position.set((col - (species.length - 1) / 2) * gapX, 0, (row - (stages.length - 1) / 2) * gapZ);
  pet.group.rotation.y = turn;
  scene.add(pet.group);
  pets.push(pet);
}));

const camera = new PerspectiveCamera(only ? 22 : 30, 1, 0.1, 100);
const tall = Number(q.get("y") ?? 0.42);
const fit = () => {
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  const far = Number(q.get("far") ?? (only ? 3.2 + species.length * 1.1 + stages.length * 1.2 : 13.5));
  camera.position.set(0, far * tall + 0.4, far);
  camera.lookAt(0, 0.45, 0);
  camera.updateProjectionMatrix();
};
addEventListener("resize", fit);
fit();

const pace = Number(q.get("pace") ?? 0);
// ?game: sat at its TV with the pad. ?talk=1: its turn at a table, ?talk=0 listening.
const mood = { busy: q.has("busy"), hover: q.has("hover"), still: q.has("still"), working: q.has("work"), pace, walked: 0, down: q.has("work") || q.has("game") || q.has("talk"), turn: Number(q.get("bank") ?? 0), gaming: q.has("game"), talk: q.has("talk") ? Number(q.get("talk") || 1) : undefined };
const freeze = q.get("t");
document.title = "ready";
renderer.setAnimationLoop((now) => {
  const t = freeze ? Number(freeze) : now / 1000;
  const span = Number(q.get("span") ?? (mood.working ? 9.8 : 0.8));
  pets.forEach((p, i) => {
    const at = t + (strip ? (i / strip) * span : 0);
    // A frozen moment is run up to, so what eases in has eased in.
    for (let k = freeze ? 40 : 0; k >= 0; k--) {
      mood.walked = (at - k / 30) * (0.55 + 0.7 * pace) * (pace > 0 ? 1 : 0);
      p.tick(at - k / 30, mood);
    }
  });
  renderer.render(scene, camera);
});
