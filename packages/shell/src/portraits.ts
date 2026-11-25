// A picture of each creature, made from the same sculpted forms as the room, so choosing one shows what you get.
// Drawn once per page by one small offscreen renderer and kept as image URLs.
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { AmbientLight, DirectionalLight, PerspectiveCamera, PMREMGenerator, Scene, WebGPURenderer } from "three/webgpu";
import { makeMaterials } from "./scene/objects/materials.ts";
import { makePet } from "./scene/objects/pets/pet.ts";
import { SPECIES } from "./types.ts";
import type { Species } from "./types.ts";

const SIZE = 192;
let made: Promise<Record<Species, string>> | null = null;

async function draw(): Promise<Record<Species, string>> {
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
  const mats = makeMaterials();
  const out = {} as Record<Species, string>;
  for (const s of SPECIES) {
    const pet = makePet(s, 2, mats);
    pet.group.rotation.y = -0.35;
    pet.tick(0, { busy: false, hover: true, still: true });
    scene.add(pet.group);
    await renderer.compileAsync(scene, camera);
    renderer.render(scene, camera);
    // Read back in the same task as the draw, before the canvas is presented and cleared.
    out[s] = canvas.toDataURL("image/png");
    scene.remove(pet.group);
  }
  renderer.dispose();
  return out;
}

/** Every species' picture, drawn on first ask. */
export const creaturePortraits = (): Promise<Record<Species, string>> => (made ??= draw().catch((e) => { made = null; throw e; }));
