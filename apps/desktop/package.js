// Builds Opal.app into apps/desktop/out. pnpm app
// The app is a thin shell: it holds the wrapper (main.js) and the path of the Opal folder it runs, the copy in use
// beside this staging folder, so a release changes what it runs without building it again.
//   pnpm app                   for the copy in use (as pnpm release names it, or EGG_IN_USE)
//   pnpm app --here            for this folder itself (to try the wrapper on staging)
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { packager } from "@electron/packager";

const here = import.meta.dirname;
const ROOT = resolve(here, "..", "..");
const inUse = existsSync(join(ROOT, ".egg-in-use"));
const target = process.argv.includes("--here") || inUse ? ROOT : resolve(process.env.EGG_IN_USE ?? join(ROOT, "..", `${basename(ROOT)} IN USE`));
const electronVersion = JSON.parse(readFileSync(join(here, "node_modules", "electron", "package.json"), "utf8")).version;

// Only what the shell needs: the wrapper, its package file and the folder it runs.
const stage = mkdtempSync(join(tmpdir(), "opal-app-"));
cpSync(join(here, "main.js"), join(stage, "main.js"));
writeFileSync(join(stage, "package.json"), JSON.stringify({ name: "opal", productName: "Opal", version: "0.1.0", type: "module", main: "main.js" }, null, 2));
writeFileSync(join(stage, "opal.json"), JSON.stringify({ root: target }, null, 2));

const [path] = await packager({
  dir: stage, out: join(here, "out"), overwrite: true, platform: "darwin", arch: process.arch,
  name: "Opal", appBundleId: "app.opal.desktop", appCategoryType: "public.app-category.productivity",
  electronVersion, icon: join(here, "icon", "opal.icns"), darwinDarkModeSupport: true, prune: false,
  usageDescription: { Camera: "Hands and pointing.", Microphone: "Talking to Opal." },
  extendInfo: { NSLocationWhenInUseUsageDescription: "Weather and light in the room.", NSLocationUsageDescription: "Weather and light in the room." },
});
rmSync(stage, { recursive: true, force: true });
const appPath = join(path, "Opal.app");
// Signed for this Mac only (no Apple account): enough for the camera and microphone prompts to keep their answer.
execFileSync("codesign", ["--force", "--deep", "--sign", "-", appPath], { stdio: "inherit" });
console.log(`${appPath}\nRuns ${target}`);
