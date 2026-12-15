// Builds the network's own browser scripts (frame/ and world/) into public/_egg, which the worker serves as static files.
// Wrangler runs this before every dev start and deploy.
import { copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "_egg");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build({
  entryPoints: [join(root, "frame", "frame.ts"), join(root, "frame", "account.ts"), join(root, "frame", "link.ts"), join(root, "world", "own", "ai-popup.ts"), { in: join(root, "world", "loading.ts"), out: "world" }, join(root, "world", "sculpt-worker.ts")],
  outdir: out, bundle: true, splitting: true, format: "esm", target: "es2022", minify: true, legalComments: "none",
  entryNames: "[name]", chunkNames: "c-[hash]", logLevel: "warning",
});
copyFileSync(join(root, "world", "own", "ai-popup.html"), join(out, "ai-popup.html"));
copyFileSync(join(root, "frame", "egg.css"), join(out, "egg.css"));
copyFileSync(join(root, "frame", "link.css"), join(out, "link.css"));
copyFileSync(join(root, "../desktop/icon/opal.svg"), join(out, "opal.svg"));
const tokens = readFileSync(join(root, "../../packages/blocks/src/styles/tokens.css"), "utf8");
writeFileSync(join(out, "account.css"), tokens + "\n" + readFileSync(join(root, "frame", "account.css"), "utf8"));
cpSync(join(root, "../web/public/creature-thumbnails"), join(out, "creature-thumbnails"), { recursive: true });
// Each part of the world's page keeps its own look beside it. They go out as one sheet, the page's own first.
const sheets = readdirSync(join(root, "world")).filter((f) => f.endsWith(".css")).sort((a, b) => Number(b === "world.css") - Number(a === "world.css") || a.localeCompare(b));
const worldStyles = sheets.map((f) => readFileSync(join(root, "world", f), "utf8"));
worldStyles.unshift(tokens);
worldStyles.push(readFileSync(join(root, "../../packages/shell/src/creature-picker.css"), "utf8"));
writeFileSync(join(out, "world.css"), worldStyles.join("\n"));
// The world draws its labels on a canvas, so its typeface is a file of its own and not a hope about the visitor's computer.
const geist = dirname(createRequire(import.meta.url).resolve("@fontsource-variable/geist/package.json"));
copyFileSync(join(geist, "files", "geist-latin-wght-normal.woff2"), join(out, "geist.woff2"));
// Titles are set in Egg's serif. It is the app's package: without it the page falls back to the computer's own serif.
try {
  const serif = dirname(createRequire(join(root, "..", "web", "package.json")).resolve("@fontsource/instrument-serif/package.json"));
  copyFileSync(join(serif, "files", "instrument-serif-latin-400-normal.woff2"), join(out, "instrument-serif.woff2"));
} catch { /* the fallback serif shows */ }
