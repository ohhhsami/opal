// Asking a hatchling to make a creature (plan/37-creatures.md, Making one): what it should be, and optionally
// something to go by, a creature already held or a 3D file. What it goes by is handed over as notes in words
// and four pictures, so the hatchling sees it from every side. Nothing of a model file is kept.
import type { CreatureRef } from "@egg/schema";
import { type Reference, referenceFromFile, referenceOf } from "@egg/shell";
import { post, upload } from "../api.ts";

export type GoBy = { file: File } | { ref: CreatureRef; name: string } | null;

async function pictures(ref: Reference): Promise<{ id: string }[]> {
  const out: { id: string }[] = [];
  for (const [side, url] of Object.entries(ref.views)) {
    const blob = await (await fetch(url)).blob();
    const f = new File([blob], `${ref.name || "reference"}-${side}.png`, { type: "image/png" });
    out.push({ id: (await upload(f)).id });
  }
  return out;
}

/**
 * Asks the hatchling, in a conversation of its own about this body (plan/17-conversation.md, Made apart): never its
 * thread, never handed to a helper. `whose` is the hatchling whose body it is, and the one asked. The hatchling answers
 * with ideas first; what it writes waits on the turntable for Keep. Returns the conversation.
 */
export async function askForCreature(whose: { id: string; name: string }, what: string, goBy: GoBy): Promise<string> {
  let ref: Reference | null = null;
  if (goBy && "file" in goBy) ref = await referenceFromFile(goBy.file, goBy.file.name.replace(/\.[^.]+$/, ""));
  else if (goBy) ref = await referenceOf(goBy.ref);
  const attachments = ref ? await pictures(ref).catch(() => []) : [];
  const context = [
    `The owner asked for a creature: a body for ${whose.name} (${whose.id}). Load the make-a-creature skill. Ideas first: three, each one short line, as your reply, and let the owner pick. When the owner picks, sculpt the anatomy and surface markings from their request and the chosen line. Compare the rendered draft with both. Write it with the creature tool, for: hatchling, hatchling: ${whose.id}. The owner keeps it on the turntable.`,
    ref ? `Go by this${ref.kind === "model" ? " 3D model" : " creature"} (pictures attached, front, side, back, turned):\n${ref.notes}` : "",
    ref?.doc ? `Its document:\n${JSON.stringify(ref.doc)}` : "",
  ].filter(Boolean).join("\n\n").slice(0, 3900);
  const { talk } = await post<{ talk: string }>("/api/makes", { text: `Make ${whose.name} a new body: ${what.trim() || "surprise me"}`.slice(0, 2000), hatchling: whose.id, title: `Body for ${whose.name}`, context, ...(attachments.length ? { attachments } : {}) });
  return talk;
}
