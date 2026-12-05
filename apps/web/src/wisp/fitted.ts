// The cursor of a creature that is not one of the ten: fitted from a picture of it the first time it is needed
// (fit.ts), and kept. The picture is drawn by the shell as the room would draw the creature, so a Monster, a
// figure and one made in this egg all come out of the same few lines, and a new one needs nothing written for it.
import type { CreatureDoc } from "@egg/schema";
import { creatureFront, creaturesVersion, onCreatures, resolveCreature } from "@egg/shell";
import { useEffect, useState, useSyncExternalStore } from "react";
import { fit } from "./fit.ts";
import { fittedPet, wispPet, type WispPet } from "./pets.ts";

// One of Egg's own is the same for good. A made one is kept by its document, so writing it again fits it again.
const byRef = new Map<string, Promise<WispPet | null>>();
const byDoc = new WeakMap<object, Promise<WispPet | null>>();

/** A creature's fitted cursor, or null for one of the ten (written by hand) and where no picture can be drawn. */
export function fitted(ref: string): Promise<WispPet | null> {
  const found = resolveCreature(ref);
  if (found.from === "ten") return Promise.resolve(null);
  const made = found.from === "made" ? found.doc : undefined;
  if (made) return fittedDraft(made);
  let p = byRef.get(found.ref);
  if (!p) { p = fitPicture(found.ref); byRef.set(found.ref, p); }
  return p;
}

function fitPicture(creature: CreatureDoc | string): Promise<WispPet | null> {
  return creatureFront(creature).then(front => { const f = fit(front); return f ? fittedPet(f) : null; }).catch(() => null);
}

/** A draft has no reference until Keep. Fit the very document on the turntable. */
export function fittedDraft(doc: CreatureDoc): Promise<WispPet | null> {
  let p = byDoc.get(doc);
  if (!p) {
    p = fitPicture(doc);
    byDoc.set(doc, p);
    void p.then(pet => { if (!pet) byDoc.delete(doc); });
  }
  return p;
}

/** The creature a cursor rests as: at once the one written by hand or a plain stand-in, then its own once fitted. Null for none. */
export function useWispPet(ref: string | null): WispPet | null {
  const made = useSyncExternalStore(onCreatures, creaturesVersion);
  const [own, setOwn] = useState<{ ref: string; pet: WispPet } | null>(null);
  useEffect(() => {
    if (!ref) return;
    let live = true;
    void fitted(ref).then((pet) => { if (live && pet) setOwn({ ref, pet }); });
    return () => { live = false; };
  }, [ref, made]);
  return !ref ? null : own?.ref === ref ? own.pet : wispPet(ref);
}
