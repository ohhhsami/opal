// Builds Opal.app into apps/desktop/out. pnpm app
// On the owner's Mac the app is a thin shell: it holds the wrapper (main.js) and the path of the Opal folder it runs,
// the copy in use beside this staging folder, so a release changes what it runs without building it again.
//   pnpm app                   for the copy in use (as pnpm release names it, or EGG_IN_USE)
//   pnpm app --here            for this folder itself (to try the wrapper on staging)
//   pnpm app --standalone      an app to give away: it carries the code and sets itself up (plan/53-mac-app.md),
//                              into out/standalone with a zip beside it. --arch x64 or universal for other Macs.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { packager } from "@electron/packager";
import { archive, manifest } from "./standalone.js";

const here = import.meta.dirname;
const ROOT = resolve(here, "..", "..");
const inUse = existsSync(join(ROOT, ".egg-in-use"));
const target = process.argv.includes("--here") || inUse ? ROOT : resolve(process.env.EGG_IN_USE ?? join(ROOT, "..", `${basename(ROOT)} IN USE`));
const standalone = process.argv.includes("--standalone");
const arch = process.argv.includes("--arch") ? process.argv[process.argv.indexOf("--arch") + 1] : process.arch;
const electronVersion = JSON.parse(readFileSync(join(here, "node_modules", "electron", "package.json"), "utf8")).version;

// Only what the shell needs: the wrapper and its setup, its package file, and the folder it runs or the code it carries.
const stage = mkdtempSync(join(tmpdir(), "opal-app-"));
for (const f of ["main.js", "setup.js", "latest.js", "fetch.js", "setup-window.js", "setup.html", "setup-page.js", "setup-preload.cjs"]) cpSync(join(here, f), join(stage, f));
writeFileSync(join(stage, "package.json"), JSON.stringify({ name: "opal", productName: "Opal", version: "0.1.0", type: "module", main: "main.js" }, null, 2));
const res = mkdtempSync(join(tmpdir(), "opal-res-"));
writeFileSync(join(stage, "opal.json"), JSON.stringify(standalone ? { bundle: manifest(target) } : { root: target }, null, 2));
const extraResource = standalone ? [archive(target, res)] : [];

const [path] = await packager({
  dir: stage, out: join(here, "out", ...(standalone ? ["standalone"] : [])), overwrite: true, platform: "darwin", arch, extraResource,
  name: "Opal", appBundleId: "app.opal.desktop", appCategoryType: "public.app-category.productivity",
  electronVersion, icon: join(here, "icon", "opal.icns"), darwinDarkModeSupport: true, prune: false,
  usageDescription: { Camera: "Hands and pointing.", Microphone: "Talking to Opal." },
  extendInfo: { NSLocationWhenInUseUsageDescription: "Weather and light in the room.", NSLocationUsageDescription: "Weather and light in the room." },
});
rmSync(stage, { recursive: true, force: true });
rmSync(res, { recursive: true, force: true });
const appPath = join(path, "Opal.app");
// Signed with no Apple account: enough for the camera and microphone prompts to keep their answer. Another Mac opens
// it once from Privacy & Security, "Open Anyway"; a Developer ID and notarization would remove that step.
execFileSync("codesign", ["--force", "--deep", "--sign", "-", appPath], { stdio: "inherit" });
if (standalone) {
  const zip = join(here, "out", "standalone", `Opal-${arch}.zip`);
  rmSync(zip, { force: true });
  execFileSync("/usr/bin/ditto", ["-c", "-k", "--sequesterRsrc", "--keepParent", appPath, zip]);
  console.log(`${appPath}\n${zip}\nCarries ${target}`);
} else console.log(`${appPath}\nRuns ${target}`);
