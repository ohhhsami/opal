// Builds the network's own browser scripts (frame/) into public/_egg, which the worker serves as static files.
// Wrangler runs this before every dev start and deploy.
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "_egg");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build({
  entryPoints: [join(root, "frame", "frame.ts"), join(root, "frame", "account.ts")],
  outdir: out, bundle: true, splitting: true, format: "esm", target: "es2022", minify: true, legalComments: "none",
  entryNames: "[name]", chunkNames: "c-[hash]", logLevel: "warning",
});
copyFileSync(join(root, "frame", "egg.css"), join(out, "egg.css"));
