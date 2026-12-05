// A picture of a creature, made from the same sculpted forms as the room, so choosing one shows what you get.
// One small offscreen renderer draws each creature the first time it is asked for, one at a time, and keeps the
// image URL. Nothing is drawn for creatures nobody looks at, so the number of them does not matter.
import { CREATURE_THUMBNAIL_SIZE, type CreatureDoc, type CreatureRef } from "@egg/schema/creature";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { AmbientLight, DirectionalLight, OrthographicCamera, PerspectiveCamera, PMREMGenerator, Scene, WebGPURenderer } from "three/webgpu";
import type { Object3D } from "three/webgpu";
import { framedPortrait } from "./portrait-frame.ts";
import type { Look } from "./scene/objects/looks/look.ts";
import { makeMaterials } from "./scene/objects/materials.ts";
import { makeCreature } from "./scene/objects/pets/creature.ts";

const SIZE = 256;

type Studio = { canvas: HTMLCanvasElement; renderer: WebGPURenderer; scene: Scene; camera: PerspectiveCamera; mats: ReturnType<typeof makeMaterials>; key: DirectionalLight; fill: AmbientLight };
let studio: Promise<Studio> | null = null;
let queue: Promise<unknown> = Promise.resolve();
const done = new Map<string, Promise<string>>();
const drawn = new WeakMap<CreatureDoc, Map<string, Promise<string>>>();
const looks = new WeakMap<Look, number>();
let lookCount = 0;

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
  const fill = new AmbientLight(0xfff4e6, 0.4 * Math.PI);
  scene.add(key, fill);
  const camera = new PerspectiveCamera(24, 1, 0.1, 50);
  camera.position.set(0, 0.82, 2.05);
  camera.lookAt(0, 0.33, 0);
  return { canvas, renderer, scene, camera, mats: makeMaterials(), key, fill };
}

async function draw(what: CreatureRef | CreatureDoc, look?: Look, size = SIZE, dark = false): Promise<string> {
  const st = await (studio ??= open().catch((e) => { studio = null; throw e; }));
  const pet = makeCreature(what, 2, st.mats, { look });
  pet.group.rotation.y = -0.35;
  pet.tick(0, { busy: false, hover: true, still: true });
  st.scene.add(pet.group);
  st.scene.userData.creatureNight = dark;
  st.renderer.setSize(size * 2, size * 2, false);
  try {
    await st.renderer.compileAsync(st.scene, st.camera);
    for (const zoom of [0.68, 0.34, 0.17]) {
      st.camera.zoom = zoom;
      st.camera.updateProjectionMatrix();
      st.renderer.render(st.scene, st.camera);
      const portrait = framedPortrait(st.canvas, size);
      if (portrait) return portrait;
    }
    // An empty or unusually large custom drawing still gets a PNG of the requested size.
    st.renderer.setSize(size, size, false);
    st.renderer.render(st.scene, st.camera);
    return st.canvas.toDataURL("image/png");
  } finally {
    st.scene.userData.creatureNight = false;
    st.scene.remove(pet.group);
    st.camera.zoom = 1;
    st.camera.updateProjectionMatrix();
    st.renderer.setSize(SIZE, SIZE, false);
  }
}

/** Draw once when keeping a custom creature or baking the built-in files. Never called by a picker tile. */
export function drawCreatureThumbnail(what: CreatureRef | CreatureDoc, look?: Look, dark = false): Promise<string> {
  const p = queue.then(() => draw(what, look, CREATURE_THUMBNAIL_SIZE, dark));
  queue = p.catch(() => undefined);
  return p;
}

/** Attach a PNG when importing or copying a body whose file does not carry one already. */
export async function withCreatureThumbnail(doc: CreatureDoc, look?: Look): Promise<CreatureDoc> {
  if (doc.thumbnail) return doc;
  const thumbnail = await drawCreatureThumbnail(doc, look).catch(() => undefined);
  return thumbnail ? { ...doc, thumbnail } : doc;
}

/**
 * One creature's picture, drawn the first time it is asked for: a pack creature or `own:<id>` by reference, or a
 * document as it is. An `own:` reference the page does not have yet gives its stand-in's picture and is drawn
 * again once the document arrives. `look` draws it in another look than felt.
 */
export function creaturePortrait(what: CreatureRef | CreatureDoc, look?: Look, dark = false): Promise<string> {
  if (look && !looks.has(look)) looks.set(look, ++lookCount);
  const style = `${look ? looks.get(look) : 0}/${dark}`;
  const start = (): Promise<string> => {
    const p = queue.then(() => draw(what, look, SIZE, dark));
    queue = p.catch(() => undefined);
    return p;
  };
  if (typeof what !== "string") {
    let by = drawn.get(what);
    if (!by) drawn.set(what, (by = new Map()));
    let p = by.get(style);
    if (!p) {
      by.set(style, (p = start()));
      p.catch(() => by!.delete(style));
    }
    return p;
  }
  const key = `${what}/${style}`;
  let p = done.get(key);
  if (!p) {
    p = start();
    p.catch(() => done.delete(key));
    done.set(key, p);
  }
  return p;
}

/** Forgets a reference's picture, as when the document behind `own:<id>` arrives or is written again. */
export function forgetPortrait(ref: CreatureRef): void {
  for (const key of [...done.keys()]) if (key.startsWith(`${ref}/`)) done.delete(key);
}

/** The sides something is drawn from to be looked over: its front, its left side with its front to the right, its back, and a little turned. */
export const VIEWS = ["front", "side", "back", "turned"] as const;
export type View = (typeof VIEWS)[number];
/** One picture: as an image, as how much of each pixel is covered (0 to 255, row by row), for its outline, and as its pixels (r, g, b, a). */
export type Seen = { url: string; alpha: Uint8ClampedArray; size: number; rgba: Uint8ClampedArray };
const TURN: Record<View, number> = { front: 0, side: Math.PI / 2, back: Math.PI, turned: -0.6 };
/** A picture shows this much, in the units of what it draws: one and a half across and up, the floor at the bottom. */
export const PICTURE_SPAN = 1.5;

/**
 * Pictures of anything, square on, in the room's light and with nothing behind it. `build` makes the thing with
 * the studio's materials, one unit tall, standing on y = 0 and facing +z. Drawn in turn with the portraits.
 * `flat` lights it evenly from everywhere, so each part shows in its own colour with no shade on it.
 */
export function picturesOf(build: (mats: ReturnType<typeof makeMaterials>) => Object3D, views: readonly View[] = VIEWS, size = 384, flat = false): Promise<Record<View, Seen>> {
  const p = queue.then(async () => {
    const st = await (studio ??= open().catch((e) => { studio = null; throw e; }));
    const object = build(st.mats);
    const readback = document.createElement("canvas");
    readback.width = readback.height = size;
    const pen = readback.getContext("2d", { willReadFrequently: true })!;
    const camera = new OrthographicCamera(-PICTURE_SPAN / 2, PICTURE_SPAN / 2, PICTURE_SPAN - 0.02, -0.02, 0.1, 50);
    camera.position.set(0, 0, 10);
    const out = {} as Record<View, Seen>;
    st.renderer.setSize(size, size, false);
    st.scene.add(object);
    const lit = { key: st.key.intensity, fill: st.fill.intensity, tint: st.fill.color.getHex(), around: st.scene.environmentIntensity };
    if (flat) {
      st.key.intensity = 0;
      st.scene.environmentIntensity = 0;
      st.fill.intensity = Math.PI;
      st.fill.color.setHex(0xffffff);
    }
    try {
      await st.renderer.compileAsync(st.scene, camera);
      for (const view of views) {
        object.rotation.y = TURN[view];
        st.renderer.render(st.scene, camera);
        // Read back in the same task as the draw, before the canvas is presented and cleared.
        const url = st.canvas.toDataURL("image/png");
        pen.clearRect(0, 0, size, size);
        pen.drawImage(st.canvas, 0, 0, size, size);
        const data = pen.getImageData(0, 0, size, size).data;
        const alpha = new Uint8ClampedArray(size * size);
        for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3]!;
        out[view] = { url, alpha, size, rgba: data };
      }
    } finally {
      st.scene.remove(object);
      st.key.intensity = lit.key;
      st.fill.intensity = lit.fill;
      st.fill.color.setHex(lit.tint);
      st.scene.environmentIntensity = lit.around;
      st.renderer.setSize(SIZE, SIZE, false);
    }
    return out;
  });
  queue = p.catch(() => undefined);
  return p;
}
