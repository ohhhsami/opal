// A manual harness for the collection layouts. It borrows the web app's build tools, so it compiles the same
// way: React Compiler on. Run from the repo root: apps/web/node_modules/.bin/vite packages/blocks/demo --port 5198
import { createRequire } from "node:module";

const web = createRequire(new URL("../../../apps/web/package.json", import.meta.url));
const { default: react, reactCompilerPreset } = web("@vitejs/plugin-react");
const { default: babel } = web("@rolldown/plugin-babel");

export default {
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
  server: { port: 5198, strictPort: true, host: "127.0.0.1" },
};
