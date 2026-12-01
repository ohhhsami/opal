// The Monsters pack, every line at every stage, in the room's light. The chips set what they do; drag turns them.
// ?line=furlo,embry shows some; ?stage=2 one stage; ?mode=idle|walk|fly|still; ?shapes shows silhouettes alone;
// ?turn=0.6 turns them; ?with=puppy,owl stands some of the ten beside them; ?t=3 freezes a moment; ?far=9 steps back.
// ?work, ?sleep, ?game, ?talk and ?call put them at the board, in the nest, at the TV, at a table and in the booth.
// ?rows with a few lines stands each line in a row of its own, newborn to grown.
// ?sheet=furlo is one line from the front, three quarters, the side and behind, a stage to a column.
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { AmbientLight, DirectionalLight, Mesh, MeshBasicNodeMaterial, OrthographicCamera, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowNodeMaterial, VSMShadowMap, WebGPURenderer } from "three/webgpu";
import type { Material } from "three/webgpu";
import { makeMaterials } from "../src/scene/objects/materials.ts";
import { MONSTERS } from "../src/scene/objects/pets/monsters/index.ts";
import { makePet } from "../src/scene/objects/pets/pet.ts";
import type { Mood, Pet } from "../src/scene/objects/pets/pet.ts";

const q = new URLSearchParams(location.search);
const sheet = q.get("sheet");
const lines = sheet ? [sheet] : [...(q.get("with")?.split(",") ?? []), ...(q.get("line")?.split(",") ?? Object.keys(MONSTERS))];
const stages = q.get("stage") ? q.get("stage")!.split(",").map(Number) : [1, 2, 3, 4];
const MODES = ["idle", "walk", "fly", "still"] as const;
type Mode = (typeof MODES)[number];
let mode: Mode = (MODES as readonly string[]).includes(q.get("mode") ?? "") ? (q.get("mode") as Mode) : sheet ? "still" : "idle";
let shapes = q.has("shapes");
let turn = Number(q.get("turn") ?? 0);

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
Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });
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
type Stood = { pet: Pet; turn: number; stage: number; col: number };
const stood: Stood[] = [];
// A sheet is a turnaround: each row another side of it, with no floor between the rows.
const VIEWS = [0, 0.7, Math.PI / 2, Math.PI];
const gapX = sheet ? 1.25 : 1.12;
// Each is sculpted the first time it is asked for, which takes a moment: they are stood one at a time, the
// picture drawn between, so the page fills as they come and is never blank while it waits.
const arrive = async () => {
  for (const [row, stage] of stages.entries()) for (const [col, ref] of lines.entries()) for (const [v, view] of (sheet ? VIEWS : [0]).entries()) {
    const pet = makePet(ref, stage, mats, sheet ? 0 : col * 1.7 + row * 0.9);
    if (sheet) pet.group.position.set((row - (stages.length - 1) / 2) * gapX, -v * 1.5, 0);
    scene.add(pet.group);
    stood.push({ pet, turn: view, stage, col });
    place();
    dress();
    await new Promise((done) => setTimeout(done));
  }
  (window as never as { ready: boolean }).ready = true;
};
floor.visible = !sheet;
// Which stages are out. The newborn stand in front, so nothing small is hidden.
const out = new Set(stages);
const alone = lines.length === 1;
// The whole pack stands in cells: five lines across, each a row of its stages, the first lines at the back.
const ACROSS = 5;
const cell = () => out.size * 0.95 + 0.7;
const strips = !alone && q.has("rows");
const place = () => {
  if (sheet) return;
  const rows = stages.filter((s) => out.has(s));
  for (const s of stood) {
    const row = rows.indexOf(s.stage);
    s.pet.group.visible = row >= 0;
    // One line alone stands in a row, newborn to grown. The whole pack stands a line to a column.
    if (alone) s.pet.group.position.set((row - (rows.length - 1) / 2) * 1.5, 0, 0);
    else if (strips) s.pet.group.position.set((row - (rows.length - 1) / 2) * 1.5, 0, (s.col - (lines.length - 1) / 2) * 2.5);
    else s.pet.group.position.set(((s.col % ACROSS) - (Math.min(ACROSS, lines.length) - 1) / 2) * cell() + (row - (rows.length - 1) / 2) * 0.95, 0, (Math.floor(s.col / ACROSS) - (Math.ceil(lines.length / ACROSS) - 1) / 2) * 2.5);
  }
};
place();

// Silhouettes: every piece in one flat ink, nothing else in the picture.
const ink = new MeshBasicNodeMaterial();
ink.color.set("#1b1436");
const worn = new Map<Mesh, Material | Material[]>();
const dress = () => {
  for (const { pet } of stood) pet.group.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    if (!worn.has(m)) worn.set(m, m.material);
    m.material = shapes ? ink : worn.get(m)!;
  });
  floor.visible = !sheet && !shapes;
};
dress();

const persp = new PerspectiveCamera(30, 1, 0.1, 100);
const ortho = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
const camera = sheet ? ortho : persp;
const fit = () => {
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  const aspect = innerWidth / innerHeight;
  if (sheet) {
    const high = VIEWS.length * 1.5 + 0.3;
    const half = Math.max(high / 2, (stages.length * gapX + 0.4) / 2 / aspect);
    Object.assign(ortho, { left: -half * aspect, right: half * aspect, top: half, bottom: -half });
    ortho.position.set(0, 1.5 - high / 2 + 1.2, 12);
    ortho.lookAt(0, 1.5 - high / 2 - 0.1, 0);
    ortho.updateProjectionMatrix();
    return;
  }
  persp.aspect = aspect;
  // Far enough to take in the nearest row across, and higher the more rows there are behind each other.
  const rows = alone ? 1 : strips ? lines.length : Math.ceil(lines.length / ACROSS);
  const deep = (rows - 1) * 2.5;
  const across = alone || strips ? out.size * 1.5 : (Math.min(ACROSS, lines.length) - 1) * cell() + out.size * 0.95;
  const tall = Number(q.get("y") ?? (strips ? 0.42 : rows > 1 ? 0.62 : 0.3));
  const far = Number(q.get("far") ?? Math.max(3.4, (across * 0.5 + 0.5) / (Math.tan((15 * Math.PI) / 180) * aspect) / Math.hypot(1, tall) + deep * 0.5));
  persp.position.set(0, far * tall + 0.5, far);
  persp.lookAt(0, 0.55, 0);
  persp.updateProjectionMatrix();
};
addEventListener("resize", fit);
fit();

// The chips: what they are doing, and silhouettes.
const nav = document.getElementById("modes")!;
const chip = (label: string, on: () => boolean, press: () => void) => {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = () => {
    press();
    for (const c of chips) c();
  };
  nav.append(b);
  return () => b.setAttribute("aria-pressed", String(on()));
};
const chips = [
  ...MODES.slice(0, 3).map((m) => chip(m[0]!.toUpperCase() + m.slice(1), () => mode === m, () => (mode = m))),
  chip("Shapes", () => shapes, () => {
    shapes = !shapes;
    dress();
  }),
  // A stage to a chip: which rows are out.
  ...(sheet ? [] : stages.map((s) => chip(String(s), () => out.has(s), () => {
    if (!out.delete(s)) out.add(s);
    if (!out.size) out.add(s);
    place();
    fit();
  }))),
];
for (const c of chips) c();
if (q.has("bare")) nav.remove();

let grab: number | null = null;
canvas.addEventListener("pointerdown", (e) => {
  grab = e.clientX;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (grab === null) return;
  turn += (e.clientX - grab) * 0.01;
  grab = e.clientX;
});
canvas.addEventListener("pointerup", () => (grab = null));

const freeze = q.get("t");
const pace = Number(q.get("pace") ?? 0.5);
renderer.setAnimationLoop((now) => {
  const t = freeze ? Number(freeze) : now / 1000;
  const going = mode === "walk" || mode === "fly";
  const mood: Mood = { busy: false, hover: q.has("hover"), still: mode === "still", pace: going ? pace : 0, walked: 0, down: mode !== "fly", working: q.has("work"), asleep: q.has("sleep") ? 1 : 0, gaming: q.has("game"), talk: q.has("talk") ? Number(q.get("talk") || 1) : undefined, call: q.has("call") ? Number(q.get("call") || 1) : undefined };
  for (const s of stood) {
    s.pet.group.rotation.y = turn + s.turn;
    // A frozen moment is run up to, so what eases in has eased in.
    for (let k = freeze ? 40 : 0; k >= 0; k--) {
      mood.walked = going ? (t - k / 30) * (0.55 + 0.7 * pace) : 0;
      s.pet.tick(t - k / 30, mood);
    }
  }
  renderer.render(scene, camera);
});
void arrive();
