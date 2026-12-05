import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

// The copy in use is marked and listens on 4317. A staging copy listens on 4318.
const IN_USE = existsSync(join(import.meta.dirname, "..", "..", ".egg-in-use"));
const DAEMON = `http://127.0.0.1:${process.env.EGG_PORT ?? (IN_USE ? 4317 : 4318)}`;
const HANDS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "packages", "hands", "assets");

/** The hand-tracking model and wasm are bundled with the app and served from /hands/, never from a CDN. */
function handsAssets(): Plugin {
  return {
    name: "egg-hands-assets",
    configureServer(server) {
      server.middlewares.use("/hands", (req, res, next) => {
        const file = join(HANDS, normalize(decodeURIComponent((req.url ?? "/").split("?")[0]!)).replace(/^(\.\.[/\\])+/, ""));
        if (!file.startsWith(HANDS) || !existsSync(file) || !statSync(file).isFile()) return next();
        res.setHeader("content-type", file.endsWith(".wasm") ? "application/wasm" : file.endsWith(".js") ? "text/javascript" : "application/octet-stream");
        createReadStream(file).pipe(res);
      });
    },
    async closeBundle() {
      const { cpSync } = await import("node:fs");
      if (existsSync(HANDS)) cpSync(HANDS, join(dirname(fileURLToPath(import.meta.url)), "dist", "hands"), { recursive: true });
    },
  };
}

// The voice detector's worklet, model and wasm ship with the app too, under a path that carries their version.
const need = createRequire(import.meta.url);
const VAD = dirname(need.resolve("@ricky0123/vad-web"));
const ORT = dirname(createRequire(join(VAD, "x")).resolve("onnxruntime-web"));
const EARS_BASE = `/ears/${(JSON.parse(readFileSync(join(VAD, "..", "package.json"), "utf8")) as { version: string }).version}/`;
const EARS_FILES: Record<string, string> = {
  "vad.worklet.bundle.min.js": VAD, "silero_vad_v6.onnx": VAD,
  "ort-wasm-simd-threaded.mjs": ORT, "ort-wasm-simd-threaded.wasm": ORT,
};

function earsAssets(): Plugin {
  return {
    name: "egg-ears-assets",
    configureServer(server) {
      server.middlewares.use(EARS_BASE.slice(0, -1), (req, res, next) => {
        const name = (req.url ?? "/").split("?")[0]!.slice(1);
        const dir = EARS_FILES[name];
        if (!dir) return next();
        res.setHeader("content-type", name.endsWith(".wasm") ? "application/wasm" : /\.m?js$/.test(name) ? "text/javascript" : "application/octet-stream");
        createReadStream(join(dir, name)).pipe(res);
      });
    },
    async closeBundle() {
      const { cpSync, mkdirSync } = await import("node:fs");
      const out = join(dirname(fileURLToPath(import.meta.url)), "dist", EARS_BASE);
      mkdirSync(out, { recursive: true });
      for (const [name, dir] of Object.entries(EARS_FILES)) cpSync(join(dir, name), join(out, name));
    },
  };
}

export default defineConfig({
  define: { __EARS_BASE__: JSON.stringify(EARS_BASE) },
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), handsAssets(), earsAssets()],
  server: { port: 5173, strictPort: true, host: "127.0.0.1", proxy: { "/api": { target: DAEMON, changeOrigin: false, ws: true } } },
  build: {
    target: "esnext", chunkSizeWarningLimit: 4000,
    rolldownOptions: { input: { index: join(import.meta.dirname, "index.html"), creatureReview: join(import.meta.dirname, "creature-review.html"), chartSamples: join(import.meta.dirname, "chart-samples.html") } },
  },
  worker: { format: "es" },
});
