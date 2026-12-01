// One creature on the turntable (src/creature-stage.ts): a chip for each creature, a chip for each move, and
// the stage it is shown at. ?creature=telly&move=dance&stage=2 starts there; ?debug shows how long it took to sculpt.
import { CREATURE_MOVES } from "@egg/schema/creature";
import type { CreatureMove } from "@egg/schema/creature";
import { CREATURE_FILE, clampCreature } from "@egg/schema/creature";
import type { CreatureDoc } from "@egg/schema/creature";
import { creatureGlb, creatureText, fileName, saveFile } from "../src/creature-file.ts";
import { REFERENCE_FILES, referenceFromFile, referenceOf } from "../src/creature-reference.ts";
import type { Reference } from "../src/creature-reference.ts";
import { ownedCreature } from "../src/scene/objects/pets/packs.ts";
import { mountCreatureStage } from "../src/creature-stage.ts";
import { FELT } from "../src/scene/objects/looks/look.ts";
import type { Look } from "../src/scene/objects/looks/look.ts";
import type { CreatureStage } from "../src/creature-stage.ts";
import { inspectCreature } from "../src/scene/objects/pets/inspect.ts";
import { packs, registerCreature } from "../src/scene/objects/pets/packs.ts";
import { SAMPLES } from "./creatures/index.ts";

const q = new URLSearchParams(location.search);
for (const s of SAMPLES) registerCreature(s.doc);
const canvas = document.getElementById("c") as HTMLCanvasElement;
const bar = (id: string) => document.getElementById(id) as HTMLElement;
let grown = Number(q.get("stage") ?? 4);
let chosen = q.get("creature") ? (SAMPLES.some((s) => s.doc.id === q.get("creature")) ? `own:${q.get("creature")}` : q.get("creature")!) : `own:${SAMPLES[0]!.doc.id}`;
let move = (q.get("move") ?? "stand") as CreatureMove;
let stage: CreatureStage | null = null;
// The outline look is the figure-look work's: shown here when it loads, to see a made creature dressed in it.
const looks: Record<string, Look> = { felt: FELT };
let look = q.get("look") ?? "felt";
try {
  looks.outline = (await import("../src/scene/objects/looks/outline.ts")).OUTLINE;
} catch { /* felt only */ }
const dressed = (): Look => looks[look] ?? FELT;

const chip = (into: HTMLElement, text: string, on: boolean, pick: () => void, colour?: string) => {
  const b = document.createElement("button");
  b.textContent = text;
  b.className = on ? "on" : "";
  if (colour) b.style.setProperty("--c", colour);
  b.onclick = pick;
  into.append(b);
};

function mount() {
  stage?.dispose();
  // A canvas that has had a renderer keeps it, so each stage gets a new one.
  const fresh = canvas.cloneNode() as HTMLCanvasElement;
  document.querySelector("canvas")!.replaceWith(fresh);
  stage = mountCreatureStage(fresh, { stage: grown, spin: q.has("spin") ? Number(q.get("spin") || 0.4) : 0, accent: q.get("accent") ?? undefined });
  const t0 = performance.now();
  stage.set(chosen, dressed());
  stage.play(move);
  void stage.ready.then(() => {
    document.title = "ready";
    if (q.has("debug")) bar("note").textContent = `${Math.round(performance.now() - t0)} ms`;
  });
  (globalThis as { stage?: CreatureStage }).stage = stage;
}

function draw() {
  const who = bar("who");
  who.replaceChildren();
  for (const pack of packs()) for (const c of pack.creatures) chip(who, c.name, c.ref === chosen, () => {
    chosen = c.ref;
    stage?.set(chosen, dressed());
    draw();
  }, c.colour);
  const how = bar("how");
  how.replaceChildren();
  for (const m of CREATURE_MOVES) chip(how, m, m === move, () => {
    move = m;
    stage?.play(m);
    draw();
  });
  const age = bar("age");
  age.replaceChildren();
  for (const n of [1, 2, 3, 4]) chip(age, String(n), n === grown, () => {
    grown = n;
    mount();
    draw();
  });
  if (looks.outline) for (const name of Object.keys(looks)) chip(age, name, name === look, () => {
    look = name;
    stage?.set(chosen, dressed());
    draw();
  }, "#ff4f8a");
  const doc = SAMPLES.find((s) => `own:${s.doc.id}` === chosen);
  if (!q.has("debug")) bar("note").textContent = doc ? [...doc.fixed, ...inspectCreature(doc.doc)].join(" · ") : "";
}

// What a hatchling is given to go by: the pictures, and under them the words.
function show(ref: Reference) {
  const panel = bar("ref");
  panel.replaceChildren();
  for (const url of Object.values(ref.views)) panel.append(Object.assign(new Image(), { src: url }));
  panel.append(Object.assign(document.createElement("pre"), { textContent: ref.notes }));
  (globalThis as { reference?: Reference }).reference = ref;
}
const here = (): CreatureDoc | null => ownedCreature(chosen);
const files = bar("file");
chip(files, "Save", false, () => here() && saveFile(fileName(here()!.name), creatureText(here()!), CREATURE_FILE.type), "#14b8b0");
chip(files, "Model", false, async () => saveFile(fileName(here()?.name ?? chosen, ".glb"), await creatureGlb(here() ?? chosen, { stage: grown }), "model/gltf-binary"), "#14b8b0");
chip(files, "Go by", false, async () => show(await referenceOf(here() ?? chosen)), "#14b8b0");
const picker = Object.assign(document.createElement("input"), { type: "file", accept: `${REFERENCE_FILES.join(",")},${CREATURE_FILE.ext}`, hidden: true });
// A creature's own file is the creature. Any other 3D file is something to go by: its rough stands on the stage.
async function opened(file: File) {
  if (file.name.endsWith(".json")) {
    const { doc } = clampCreature(await file.text());
    stage?.set(doc, dressed());
    return show(await referenceOf(doc));
  }
  const ref = await referenceFromFile(file, file.name, { up: q.get("up") === "z" ? "z" : "y" });
  show(ref);
  if (ref.rough) stage?.set(ref.rough, dressed());
}
picker.onchange = () => picker.files?.[0] && void opened(picker.files[0]);
chip(files, "Open", false, () => picker.click(), "#14b8b0");
document.body.append(picker);
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => {
  e.preventDefault();
  const file = e.dataTransfer?.files[0];
  if (file) void opened(file);
});
(globalThis as { opened?: typeof opened }).opened = opened;

mount();
draw();
