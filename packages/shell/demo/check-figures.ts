// Clamps every figure document, or those named, and prints what the clamp changed: a figure is written so that it
// changes nothing (plan/38-figure-look.md). node packages/shell/demo/check-figures.ts [name ...]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { clampCreature } from "@egg/schema/creature";

const dir = join(import.meta.dirname, "../src/scene/objects/pets/figures");
const only = process.argv.slice(2);
let bad = 0;
for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
  const name = f.replace(".json", "");
  if (only.length && !only.includes(name)) continue;
  try {
    const raw = JSON.parse(readFileSync(join(dir, f), "utf8"));
    const { doc, fixed } = clampCreature(raw);
    if (doc.id !== name) fixed.push(`id is ${doc.id}, the file is ${name}`);
    if (fixed.length) {
      bad += 1;
      console.log(name, fixed);
    }
  } catch (e) {
    bad += 1;
    console.log(name, String(e));
  }
}
console.log(bad ? `${bad} to fix` : "all clean");
