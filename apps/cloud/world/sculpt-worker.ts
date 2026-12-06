// A creature's shapes, made off the page's own thread (sculpting.ts asks). Sculpting one takes about half a second,
// which on the page's thread is half a second of nothing moving. This is a thread of its own, so it reaches into
// the shell for the sculptor alone and not through egg.ts, which brings the whole room.
import type { CreatureDoc } from "@egg/schema/creature";
import { formOf, resolveCreature } from "../../../packages/shell/src/scene/objects/pets/packs.ts";
import { sculptForm, sendSculpt } from "../../../packages/shell/src/scene/objects/pets/sculpt.ts";

export type Ask = { id: number; ref: string; doc: CreatureDoc | null; stage: number };
export type Answer = { id: number; sent: ReturnType<typeof sendSculpt>["sent"] | null };

const thread = self as unknown as { onmessage: (event: MessageEvent<Ask>) => void; postMessage(answer: Answer, transfer?: Transferable[]): void };
thread.onmessage = ({ data }) => {
  try {
    // Kept by nobody here: the shapes go to the page, which keeps them.
    const { sent, buffers } = sendSculpt(sculptForm(formOf(data.doc ?? resolveCreature(data.ref), data.stage)));
    thread.postMessage({ id: data.id, sent }, buffers);
  } catch {
    thread.postMessage({ id: data.id, sent: null });
  }
};
