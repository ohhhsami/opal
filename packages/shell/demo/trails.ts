// Every creature's trail (plan/22-room-life.md, Traces), a dozen at a time, each going round its own patch of
// floor as it would go about the room. `?page=2` is the third dozen, `?only=banner,kid` those, `?stage=3` has
// them on the wing, `?dark` is the night, `?run` goes faster, `?t=4` holds the picture at four seconds in.
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { AmbientLight, DirectionalLight, Group, Mesh, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowNodeMaterial, Vector3, VSMShadowMap, WebGPURenderer } from "three/webgpu";
import { makeMaterials } from "../src/scene/objects/materials.ts";
import { packs, resolveCreature } from "../src/scene/objects/pets/packs.ts";
import { makePet } from "../src/scene/objects/pets/pet.ts";
import { ROOM_SIZE } from "../src/scene/objects/sparkHands.ts";
import { follow } from "../src/scene/objects/trails/bits.ts";
import { makeTrailDraw } from "../src/scene/objects/trails/draw.ts";
import { traceOf, trailOf } from "../src/scene/objects/trails/own.ts";

const q = new URLSearchParams(location.search);
const PER = Number(q.get("per") ?? 12), COLS = 4;
const all = packs()[0]!.creatures.map((c) => c.ref);
const page = Number(q.get("page") ?? 0);
const refs = q.get("only")?.split(",") ?? all.slice(page * PER, page * PER + PER);
const stage = Number(q.get("stage") ?? 2);
const dark = q.has("dark");
const accent = q.get("accent") ?? "#f2a93b";
const speed = q.has("run") ? 1.25 : 0.55;

const canvas = document.getElementById("c") as HTMLCanvasElement;
const renderer = new WebGPURenderer({ canvas, antialias: true });
await renderer.init();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = VSMShadowMap;
renderer.setClearColor(dark ? 0x17102e : 0xffffff, 1);
if (dark) document.body.style.color = "#d9d2ff";

const scene = new Scene();
scene.environment = new PMREMGenerator(renderer as never).fromScene(new RoomEnvironment() as never, 0.04).texture;
scene.environmentIntensity = 0.3;
const key = new DirectionalLight(0xffffff, 0.52 * Math.PI);
key.position.set(-3.5, 12, 6.5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 });
key.shadow.radius = 12;
scene.add(key, new AmbientLight(0xfff4e6, 0.34 * Math.PI));
const floorMat = new ShadowNodeMaterial({ transparent: true, opacity: 0.3 });
floorMat.color.set("#ff9a4d");
const floor = new Mesh(new PlaneGeometry(60, 60), floorMat);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const mats = makeMaterials();
mats.setAccent(accent);
mats.setDark(dark);
const draw = makeTrailDraw();
scene.add(draw.mesh, draw.sprite);

const rows = Math.ceil(refs.length / COLS);
const names = document.getElementById("names")!;
const cast = refs.map((ref, i) => {
  const who = resolveCreature(ref);
  const pet = makePet(who.ref, stage, mats, i * 1.7);
  const body = new Group();
  body.scale.setScalar(ROOM_SIZE);
  body.add(pet.group);
  scene.add(body);
  const col = i % COLS, row = Math.floor(i / COLS);
  const label = document.createElement("span");
  const t = trailOf(who);
  label.innerHTML = `${ref}<small>${t.shape}${t.fill === "solid" ? "" : ` ${t.fill}`}${["flag", "streak", "track"].includes(t.shape) ? "" : ` ${t.way}`}${t.floor ? " floor" : ""}</small>`;
  names.append(label);
  return { pet, body, label, trace: traceOf(who, stage, i * 37 + 5, accent, dark), cx: (col - (COLS - 1) / 2) * 2.5, cz: (row - (rows - 1) / 2) * 2, phase: i * 0.9, walked: 0, x: 0, z: 0, placed: false };
});

const nav = document.getElementById("pages")!;
if (!q.has("only")) for (let p = 0; p * PER < all.length; p++) {
  const a = document.createElement("a");
  const next = new URLSearchParams(q);
  next.set("page", String(p));
  a.href = `?${next}`;
  a.textContent = String(p + 1);
  if (p === page) a.style.cssText = "color:#fff;background:#5b3df5";
  nav.append(a);
}

const camera = new PerspectiveCamera(30, 1, 0.1, 100);
const fit = () => {
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.position.set(0, 6.4, 11.6);
  camera.lookAt(0, 0.1, 0.25);
  camera.updateProjectionMatrix();
};
addEventListener("resize", fit);
fit();

const RX = 0.7, RZ = 0.4;
const hold = q.get("t");
const at = new Vector3();
let last = 0;
/** One moment further on: everyone a little further round, and their trails with them. */
function step(t: number, dt: number): void {
  for (const c of cast) {
    // Round its patch, with a stop now and then, so what a trail does when its creature stands is seen too.
    const lap = (t * speed) / 0.5 + c.phase;
    const turn = Math.floor(lap / 7) * 7 + Math.min(6, lap % 7);
    const x = c.cx + Math.cos(turn) * RX, z = c.cz + Math.sin(turn) * RZ;
    const moved = c.placed ? Math.hypot(x - c.x, z - c.z) : 0;
    c.walked += moved;
    const heading = moved > 1e-5 ? Math.atan2(x - c.x, z - c.z) : c.body.rotation.y;
    const own = c.pet.tick(t, { busy: false, hover: false, still: false, pace: dt > 0 ? Math.min(1, moved / dt / 0.55) : 0, walked: c.walked, alt: 0.8 });
    c.body.position.set(x, 0, z);
    c.body.rotation.y = heading;
    follow(c.trace, x, own * ROOM_SIZE, z, t, 1);
    Object.assign(c, { x, z, placed: true });
    at.set(x, 0, z + 0.3).project(camera);
    c.label.style.left = `${(at.x * 0.5 + 0.5) * innerWidth}px`;
    c.label.style.top = `${(-at.y * 0.5 + 0.5) * innerHeight}px`;
  }
  draw.show(cast.map((c) => c.trace), t, camera.position, 1);
}
// A held picture is walked up to in small steps, so its trails are as they would be.
if (hold) for (let t = 0; t <= Number(hold); t += 1 / 60) step(t, 1 / 60);
document.title = "ready";
renderer.setAnimationLoop((now) => {
  const t = now / 1000;
  if (!hold) step(t, Math.min(0.1, t - last));
  last = t;
  renderer.render(scene, camera);
});
