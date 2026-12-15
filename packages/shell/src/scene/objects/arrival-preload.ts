import type { Object3D, PerspectiveCamera, Scene, WebGPURenderer } from "three/webgpu";
import { BUS, ridersFor } from "../../engine/arrival.ts";
import { FIRST_BUS_GROUP } from "../../engine/bus-guests.ts";
import { FIGURES } from "./pets/figures/index.ts";
import { keepSculpt, resolveCreature, sculptKept } from "./pets/packs.ts";
import type { SentSculpt } from "./pets/sculpt.ts";

export const FIGURE_IDS = Object.keys(FIGURES);
const SEATS = BUS.windows.length + 1;
const FIRST_CAST = ridersFor("first ride", SEATS + FIRST_BUS_GROUP - 1, FIGURE_IDS.length).map(i => FIGURE_IDS[i]!);
export const FIRST_SEATED = FIRST_CAST.slice(0, SEATS);
export const FIRST_GUESTS = FIRST_CAST.slice(SEATS);

/** Leave time for the empty studio and its controls to draw between pieces of setup. */
export function arrivalIdle(): Promise<void> {
  return new Promise(done => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => done(), { timeout: 150 });
    else setTimeout(done, 0);
  });
}

/** Sculpt the stock cast off the render thread. The idle setup can still build it if a worker is unavailable. */
export function preloadArrivalFigures(signal: AbortSignal): Promise<void> {
  const refs = FIRST_CAST.filter(ref => !sculptKept(resolveCreature(ref), 1));
  if (!refs.length) return Promise.resolve();
  return new Promise(done => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./arrival-figures.worker.ts", import.meta.url), { type: "module" });
    } catch {
      done();
      return;
    }
    const finish = () => {
      signal.removeEventListener("abort", finish);
      worker.terminate();
      done();
    };
    let remaining = refs.length;
    worker.onerror = finish;
    worker.onmessage = ({ data }: MessageEvent<{ ref: string; sent: SentSculpt }>) => {
      const figure = resolveCreature(data.ref);
      if (!sculptKept(figure, 1)) keepSculpt(figure, 1, data.sent);
      if (--remaining === 0) finish();
    };
    signal.addEventListener("abort", finish, { once: true });
    try { worker.postMessage(refs); } catch { finish(); }
  });
}

/** Compile a detached asset against the studio's lighting and normal render target. */
export async function preloadArrivalObject(renderer: WebGPURenderer, object: Object3D, camera: PerspectiveCamera, scene: Scene): Promise<void> {
  const culled: Object3D[] = [];
  object.traverse(part => {
    if (part.frustumCulled) {
      part.frustumCulled = false;
      culled.push(part);
    }
  });
  try {
    await renderer.compileAsync(object, camera, scene);
  } catch (error) {
    console.warn("Opal could not prepare an arrival material ahead of time", error);
  } finally {
    for (const part of culled) part.frustumCulled = true;
  }
}
