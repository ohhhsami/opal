import { resolveCreature, sculptCreature } from "./pets/packs.ts";
import { sendSculpt } from "./pets/sculpt.ts";

self.onmessage = ({ data: refs }: MessageEvent<string[]>) => {
  for (const ref of refs) {
    const { sent, buffers } = sendSculpt(sculptCreature(resolveCreature(ref), 1));
    self.postMessage({ ref, sent }, buffers);
  }
};
