// Messages between the page and the detection worker.
import type { LandmarkFrame } from "../types.ts";

export type ToWorker =
  | { type: "init"; wasm: string; model: string }
  | { type: "frame"; t: number; bitmap: ImageBitmap }
  | { type: "close" };

export type FromWorker =
  | { type: "ready"; delegate: "GPU" | "CPU" }
  | { type: "result"; frame: LandmarkFrame }
  | { type: "error"; message: string };
