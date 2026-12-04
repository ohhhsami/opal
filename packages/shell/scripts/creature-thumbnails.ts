// Bake Egg's picker PNGs with the same portrait renderer that draws its creatures.
import { createHash } from "node:crypto";
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { packs } from "../src/scene/objects/pets/packs.ts";

const root = join(import.meta.dirname, "../../..");
const output = join(root, "apps/web/public/creature-thumbnails");
const bodies = packs()[0]!.creatures;
const available = bodies.map((creature) => creature.ref);
const variants = bodies.flatMap(({ ref, from }) => {
  const light = { ref, dark: false, path: join(output, ref + ".png") };
  return from === "figure" ? [light, { ref, dark: true, path: join(output, "dark", ref + ".png") }] : [light];
});
const args = process.argv.slice(2);
for (const ref of args) if (ref !== "--all" && !available.includes(ref)) throw new Error(`No Opal creature named ${ref}`);
const jobs = variants.filter(({ ref, path }) => args.length ? args.includes("--all") || args.includes(ref) : !existsSync(path));
if (jobs.length) {
  mkdirSync(join(output, "dark"), { recursive: true });
  const server = await createServer({ configFile: false, root, server: { host: "127.0.0.1", port: 0, watch: null }, optimizeDeps: { noDiscovery: true } });
  try {
    await server.listen();
    const address = server.httpServer!.address();
    if (!address || typeof address === "string") throw new Error("The thumbnail server did not start");
    const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-webgpu", "--enable-unsafe-swiftshader"] });
    try {
      const page = await browser.newPage();
      // An otherwise empty, same-origin page lets Vite serve the renderer with its ordinary browser imports.
      await page.route("**/creature-thumbnail-studio", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Creature thumbnails</title>" }));
      await page.goto(`http://127.0.0.1:${address.port}/creature-thumbnail-studio`);
      for (const [i, { ref, dark, path }] of jobs.entries()) {
        const url = await page.evaluate(async ({ module, ref, dark }) => (await import(module)).drawCreatureThumbnail(ref, undefined, dark) as Promise<string>, { module: "/packages/shell/src/portraits.ts", ref, dark });
        writeFileSync(path, Buffer.from(url.split(",")[1]!, "base64"));
        if ((i + 1) % 25 === 0 || i + 1 === jobs.length) console.log(`Thumbnails ${i + 1}/${jobs.length}`);
      }
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
} else console.log("Every Opal creature has a thumbnail");

// URLs get new versions when a portrait changes so a previously cached image is replaced.
for (const dark of [false, true]) {
  const versions = Object.fromEntries(variants.filter((v) => v.dark === dark).map(({ ref, path }) =>
    [ref, createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 12)]));
  const name = dark ? "creature-thumbnails-dark.json" : "creature-thumbnails.json";
  writeFileSync(join(import.meta.dirname, "../src", name), JSON.stringify(versions, null, 2) + "\n");
}
