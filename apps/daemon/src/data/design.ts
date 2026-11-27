// Delivered records are designed, never a wall of text (plan/29-delivered-records.md). This judges a batch of
// ops a hatchling writes, and finds the records a cloud half delivered that still wait for their design.
import { checkComposition, formatErrors } from "@egg/checker";
import { type Collection, compositionOf, type Definition, isLongText, type Op } from "@egg/schema";
import type { Db } from "./db.ts";
import { getRecord } from "./records.ts";

const collectionOf = (op: Op, db: Db, def: Definition): Collection | undefined => {
  if (op.op === "record.create") return def.collections[op.collection];
  if (op.op === "record.update") { const r = getRecord(db, op.id); return r ? def.collections[r.collection] : undefined; }
  return undefined;
};

/** How to write a design, told to a hatchling whenever one is asked for. */
export const DESIGN_HOW = `Put the content in the record's "body" as a design: {"format":"document"|"presentation"|"action","components":[…]}, a flat A2UI list from Egg's catalogue with a root Page, the same as a page. Keep the record's own fields for the short values (date, kind, score). Give each finding or suggestion its own Points item (a few words, an icon, a tone: green good, amber attention, red problem, blue information, violet idea, and one short line), the gist a Lead, key values Facts, the one thing to act on a Callout, steps a Todo, comparisons a table or Chart. A presentation is Page > one Deck > Slides, one idea per Slide with a short title and at most four blocks; the record's title and short fields are its cover. Make it colourful: give each Slide its own "tone", an "icon" that names its idea and a "visual" (mesh grain orbit metaballs warp swirl smoke rays cells neuro waves) whose motion suits it, or an "image" where a real picture helps (a place, a thing, a sky): get one with the picture tool, from the web or made by the image model. A document is Page > Sections. An action is a Page that fits the panel: the Todo, Buttons or Form to act now.`;

/** Why a batch cannot be applied as it is, or null. A design must check clean; a delivered record must have one. */
export function designProblem(ops: Op[], db: Db, def: Definition): string | null {
  for (const [i, op] of ops.entries()) {
    if (op.op !== "record.create" && op.op !== "record.update") continue;
    const collection = collectionOf(op, db, def);
    if (!collection) continue;
    if (op.body !== undefined && op.body !== null && typeof op.body === "object") {
      const errors = checkComposition(op.body, collection, def);
      if (errors.length) return `op ${i}: the design does not check:\n${formatErrors(errors, 12)}`;
      continue;
    }
    if (!collection.present) continue;
    const data = op.op === "record.create" ? op.data : op.set;
    const wall = typeof op.body === "string" && op.body.length > 220
      || collection.fields.some((f) => isLongText(f, data[f.id]) && String(data[f.id] ?? "").length > 220);
    const has = op.op === "record.update" && compositionOf(getRecord(db, op.id)?.body);
    if (wall && !has) return `op ${i}: ${collection.name} records are delivered as a ${collection.present}, never as a wall of text. ${DESIGN_HOW}`;
  }
  return null;
}

/** Records just written to a collection that presents its records, and still without a design. */
export function undesigned(ids: string[], db: Db, def: Definition): { id: string; collection: Collection }[] {
  const out: { id: string; collection: Collection }[] = [];
  for (const id of new Set(ids)) {
    const r = getRecord(db, id);
    const collection = r && def.collections[r.collection];
    if (r && !r.deletedAt && collection?.present && !compositionOf(r.body)) out.push({ id, collection });
  }
  return out;
}
