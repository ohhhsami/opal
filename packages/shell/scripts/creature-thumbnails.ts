// Bake Egg's picker PNGs with the same portrait renderer that draws its creatures.
import { createHash } from "node:crypto";
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { packs } from "../src/scene/objects/pets/packs.ts";

const root = join(import.meta.dirname, "../../..");
const output = join(root, "apps/web/public/creature-thumbnails");
const available = packs()[0]!.creatures.map((creature) => creature.ref);
const args = process.argv.slice(2);
for (const ref of args) if (ref !== "--all" && !available.includes(ref)) throw new Error(`No Egg creature named ${ref}`);
const refs = available.filter((ref) => args.length ? args.includes("--all") || args.includes(ref) : !existsSync(join(output, `${ref}.png`)));
if (refs.length) {
  mkdirSync(output, { recursive: true });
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
      for (const [i, ref] of refs.entries()) {
        const url = await page.evaluate(async ({ module, ref }) => (await import(module)).drawCreatureThumbnail(ref) as Promise<string>, { module: "/packages/shell/src/portraits.ts", ref });
        writeFileSync(join(output, `${ref}.png`), Buffer.from(url.split(",")[1]!, "base64"));
        if ((i + 1) % 25 === 0 || i + 1 === refs.length) console.log(`Thumbnails ${i + 1}/${refs.length}`);
      }
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
} else console.log("Every Egg creature has a thumbnail");

// URLs get new versions when a portrait changes so a previously cached image is replaced.
const versions = Object.fromEntries(available.map((ref) => [ref, createHash("sha256").update(readFileSync(join(output, `${ref}.png`))).digest("hex").slice(0, 12)]));
writeFileSync(join(import.meta.dirname, "../src/creature-thumbnails.json"), JSON.stringify(versions, null, 2) + "\n");
