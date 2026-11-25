// A picture of a creature, made from the same sculpted forms as the room, so choosing one shows what you get.
// One small offscreen renderer draws each species the first time it is asked for, one at a time, and keeps the
// image URL. Nothing is drawn for species nobody looks at, so the number of species does not matter.
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { AmbientLight, DirectionalLight, PerspectiveCamera, PMREMGenerator, Scene, WebGPURenderer } from "three/webgpu";
import { makeMaterials } from "./scene/objects/materials.ts";
import { makePet } from "./scene/objects/pets/pet.ts";
import type { Species } from "./types.ts";

const SIZE = 256;

type Studio = { canvas: HTMLCanvasElement; renderer: WebGPURenderer; scene: Scene; camera: PerspectiveCamera; mats: ReturnType<typeof makeMaterials> };
let studio: Promise<Studio> | null = null;
let queue: Promise<unknown> = Promise.resolve();
const done = new Map<Species, Promise<string>>();

async function open(): Promise<Studio> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const renderer = new WebGPURenderer({ canvas, antialias: true, alpha: true });
  await renderer.init();
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.setClearColor(0xffffff, 0);
  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer as never);
  scene.environment = pmrem.fromScene(new RoomEnvironment() as never, 0.04).texture;
  scene.environmentIntensity = 0.35;
  const key = new DirectionalLight(0xffffff, 0.6 * Math.PI);
  key.position.set(-3.5, 12, 6.5);
  scene.add(key, new AmbientLight(0xfff4e6, 0.4 * Math.PI));
  const camera = new PerspectiveCamera(24, 1, 0.1, 50);
  camera.position.set(0, 0.82, 2.05);
  camera.lookAt(0, 0.33, 0);
  return { canvas, renderer, scene, camera, mats: makeMaterials() };
}

async function draw(s: Species): Promise<string> {
  const st = await (studio ??= open().catch((e) => { studio = null; throw e; }));
  const pet = makePet(s, 2, st.mats);
  pet.group.rotation.y = -0.35;
  pet.tick(0, { busy: false, hover: true, still: true });
  st.scene.add(pet.group);
  await st.renderer.compileAsync(st.scene, st.camera);
  st.renderer.render(st.scene, st.camera);
  // Read back in the same task as the draw, before the canvas is presented and cleared.
  const url = st.canvas.toDataURL("image/png");
  st.scene.remove(pet.group);
  return url;
}

/** One species' picture, drawn the first time it is asked for. */
export function creaturePortrait(s: Species): Promise<string> {
  let p = done.get(s);
  if (!p) {
    p = queue.then(() => draw(s));
    queue = p.catch(() => undefined);
    p.catch(() => done.delete(s));
    done.set(s, p);
  }
  return p;
}
