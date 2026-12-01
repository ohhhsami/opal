// A creature as files (plan/37-creatures.md): its document (`.creature.json`) and a model any 3D program reads
// (`.glb`). Made figures save both; a pack creature has no document, so it saves its model.
import { clampCreature, CREATURE_FILE, type CreatureDoc } from "@egg/schema/creature";
import { creatureGlb, creatureText, fileName, saveFile } from "./egg.ts";

export function saveDoc(doc: CreatureDoc): void {
  saveFile(fileName(doc.name || "figure"), creatureText(doc), CREATURE_FILE.type);
}

/** The model is made on the page, in a quarter to half a second. */
export async function saveModel(what: string | CreatureDoc, name: string): Promise<void> {
  const glb = await creatureGlb(what, { stage: 4 });
  saveFile(fileName(name || "creature", ".glb"), glb, "model/gltf-binary");
}

/** Asks for a `.creature.json` and reads it through the clamp. Null when nothing was chosen. */
export function pickDocFile(): Promise<CreatureDoc | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = `${CREATURE_FILE.ext},.json,application/json`;
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      if (file.size > 256 * 1024) return resolve(null);
      void file.text().then((text) => {
        const doc = clampCreature(text).doc;
        resolve({ ...doc, name: doc.name || file.name.replace(/(\.creature)?\.json$/i, "").slice(0, 48) });
      }, () => resolve(null));
    }, { once: true });
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.click();
  });
}
