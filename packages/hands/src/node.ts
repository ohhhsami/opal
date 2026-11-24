// Node-only helpers for the app's build config. Do not import this in the browser.
import { fileURLToPath } from "node:url";

export { HANDS_ASSET_BASE, HANDS_MODEL_FILE, HANDS_WASM_DIR, HANDS_WASM_FILES } from "./assets.ts";

/** Absolute path of the folder to serve at `HANDS_ASSET_BASE`. */
export const handsAssetsDir: string = fileURLToPath(new URL("../assets/", import.meta.url));
