// A body of a kind not yet seen has to be sculpted before it can be drawn: about half a second, in which the page
// would stand still. So it is sculpted on another thread (sculpt-worker.ts) and whoever wears it shows when it is
// done. The ten of the room are sculpted before the world opens (scene.ts) and never come through here.
import type { CreatureDoc } from "@egg/schema/creature";
import { hullOf, keepSculpt, resolveCreature, sculptCreature, sculptKept, sharpened, type SentSculpt } from "./egg.ts";
import { shared } from "./stuff.ts";
import type { Answer, Ask } from "./sculpt-worker.ts";

let thread: Worker | null | undefined;
let last = 0;
const waiting = new Map<number, (sent: SentSculpt | null) => void>();
const asked = new Map<string, Promise<void>>();
const askedOf = new WeakMap<CreatureDoc, Promise<void>>();

function other(): Worker | null {
  if (thread !== undefined) return thread;
  const fail = (): void => {
    thread = null;
    for (const done of waiting.values()) done(null);
    waiting.clear();
  };
  try {
    thread = new Worker("/_egg/sculpt-worker.js", { type: "module" });
    thread.onmessage = ({ data }: MessageEvent<Answer>) => {
      waiting.get(data.id)?.(data.sent);
      waiting.delete(data.id);
    };
    thread.onerror = fail;
  } catch { fail(); }
  return thread ?? null;
}

function shapes(ask: Omit<Ask, "id">): Promise<SentSculpt | null> {
  return new Promise((done) => {
    const to = other();
    if (!to) return done(null);
    const id = ++last;
    waiting.set(id, done);
    try { to.postMessage({ id, ...ask } satisfies Ask); } catch { waiting.delete(id); done(null); }
  });
}

const nextFrame = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => done()));

/** Whether a creature's body can be made without sculpting anything. */
export const sculpted = (ref: string, stage: number): boolean => sculptKept(resolveCreature(ref), stage);

/** Has a creature sculpted, off the page's thread. Done when making its body sculpts nothing. */
export function sculptAhead(ref: string, stage: number): Promise<void> {
  const what = resolveCreature(ref);
  if (sculptKept(what, stage)) return Promise.resolve();
  const key = `${what.ref}@${stage}`;
  const known = what.doc ? askedOf.get(what.doc) : asked.get(key);
  if (known) return known;
  const going = (async () => {
    const sent = await shapes({ ref: what.ref, doc: what.doc ?? null, stage });
    // With no other thread it is sculpted here, as it would have been.
    const made = sent ? keepSculpt(what, stage, sent) : sculptCreature(what, stage);
    for (const shape of [made.body, made.head, made.tail, made.arm, made.foot]) {
      if (!shape) continue;
      shared(shape);
      if (what.doc?.look?.bare) continue;
      // What the line round it is drawn from, a shape a frame.
      await nextFrame();
      hullOf(sharpened(shape));
    }
  })().finally(() => {
    if (what.doc) askedOf.delete(what.doc);
    else asked.delete(key);
  });
  if (what.doc) askedOf.set(what.doc, going);
  else asked.set(key, going);
  return going;
}
