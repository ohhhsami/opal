import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { createReadStream, existsSync, statSync } from "node:fs";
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

export default defineConfig({
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), handsAssets()],
  server: { port: 5173, strictPort: true, host: "127.0.0.1", proxy: { "/api": { target: DAEMON, changeOrigin: false, ws: true } } },
  build: { target: "esnext", chunkSizeWarningLimit: 4000 },
  worker: { format: "es" },
});
