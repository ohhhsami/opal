// Fills packages/hands/assets, so the app ships the model and wasm itself (no CDN):
//   assets/wasm/*                    copied from @mediapipe/tasks-vision
//   assets/gesture_recognizer.task   downloaded once from Google's model store
// Run: node packages/hands/scripts/fetch-model.ts [--force]
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { HANDS_MODEL_FILE, HANDS_WASM_DIR, HANDS_WASM_FILES } from "../src/assets.ts";

// The official model, as named in the @mediapipe/tasks-vision README.
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";
// Pinned on 2026-11-24, so a changed or damaged download is noticed.
const MODEL_SHA256 = "97952348cf6a6a4915c2ea1496b4b37ebabc50cbbf80571435643c455f2b0482";

const force = process.argv.includes("--force");
const assets = fileURLToPath(new URL("../assets/", import.meta.url));
const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

async function copyWasm() {
  const require = createRequire(import.meta.url);
  const pkg = dirname(require.resolve("@mediapipe/tasks-vision"));
  const out = join(assets, HANDS_WASM_DIR);
  await mkdir(out, { recursive: true });
  for (const file of HANDS_WASM_FILES) {
    await copyFile(join(pkg, "wasm", file), join(out, file));
    console.log(`wasm   ${file}`);
  }
}

async function existingModel(path: string): Promise<Uint8Array | null> {
  try {
    if ((await stat(path)).size === 0) return null;
    return await readFile(path);
  } catch {
    return null;
  }
}

async function fetchModel() {
  const path = join(assets, HANDS_MODEL_FILE);
  const have = force ? null : await existingModel(path);
  if (have && (!MODEL_SHA256 || sha256(have) === MODEL_SHA256)) {
    console.log(`model  ${HANDS_MODEL_FILE} already present (${have.length} bytes)`);
    return;
  }
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`model download failed: ${res.status} ${res.statusText}`);
  const data = new Uint8Array(await res.arrayBuffer());
  const hash = sha256(data);
  if (MODEL_SHA256 && hash !== MODEL_SHA256) throw new Error(`model checksum mismatch: got ${hash}`);
  await writeFile(path + ".part", data);
  await rename(path + ".part", path);
  console.log(`model  ${HANDS_MODEL_FILE} downloaded (${data.length} bytes, sha256 ${hash})`);
}

await mkdir(assets, { recursive: true });
await copyWasm();
await fetchModel();
