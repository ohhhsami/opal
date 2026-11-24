// Where the model and wasm files live. They ship with the app, never from a CDN.
//
// Contract with the web app: serve the folder `packages/hands/assets` at
// `HANDS_ASSET_BASE`. `node packages/hands/scripts/fetch-model.ts` fills that folder:
//   assets/gesture_recognizer.task
//   assets/wasm/vision_wasm_internal.{js,wasm}          (main thread)
//   assets/wasm/vision_wasm_module_internal.{js,wasm}   (module worker)

export const HANDS_ASSET_BASE = "/hands/";
export const HANDS_MODEL_FILE = "gesture_recognizer.task";
export const HANDS_WASM_DIR = "wasm";
export const HANDS_WASM_FILES = [
  "vision_wasm_internal.js",
  "vision_wasm_internal.wasm",
  "vision_wasm_module_internal.js",
  "vision_wasm_module_internal.wasm",
];

/** Absolute URLs for the wasm folder and the model, given the base the app serves. */
export function handsAssetUrls(base: string = HANDS_ASSET_BASE, origin?: string): { wasm: string; model: string } {
  const withSlash = base.endsWith("/") ? base : base + "/";
  const root = origin ?? (typeof document === "undefined" ? undefined : document.baseURI);
  const abs = root ? new URL(withSlash, root).href : withSlash;
  return { wasm: abs + HANDS_WASM_DIR, model: abs + HANDS_MODEL_FILE };
}
