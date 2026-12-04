// A person's own figures on the network (plan/37-creatures.md): the account's made creatures and the reference it
// wears, and the documents of others' figures, asked for once each when someone wearing one is met. Every document
// the page holds is given to the shell, so `own:<id>` draws it; who owns which is kept here.
import { clampCreature, ownCreatureId, type CreatureDoc } from "@egg/schema/creature";
import { creatureOf, isFigureId, type FigureKept, type FiguresMine } from "@egg/schema/world";
import { inEgg, token } from "./api.ts";
import { forgetPortrait, OUTLINE, registerCreature, withCreatureThumbnail } from "./egg.ts";
import { ownApi } from "./own/api.ts";

const TIMEOUT_MS = 15_000;
const mine = new Map<string, CreatureDoc>();
const others = new Map<string, CreatureDoc>();
const asked = new Map<string, Promise<CreatureDoc | null>>();
const watching = new Set<() => void>();
let loaded: Promise<FiguresMine> | null = null;

const told = (): void => watching.forEach((fn) => fn());
/** Told when the account's own figures change. */
export function onMine(fn: () => void): () => void {
  watching.add(fn);
  return () => void watching.delete(fn);
}

async function read<T>(path: string): Promise<T> {
  const res = await fetch(path, { headers: token ? { authorization: `Bearer ${token}` } : {}, credentials: "same-origin", signal: AbortSignal.timeout(TIMEOUT_MS) });
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new Error(body?.error ?? `The world answered ${res.status}`);
  return body as T;
}

function hold(doc: CreatureDoc, own: boolean): CreatureDoc {
  if (own) mine.set(doc.id, doc);
  else others.set(doc.id, doc);
  forgetPortrait(`own:${doc.id}`);
  registerCreature(doc);
  return doc;
}

/** The account's figures, oldest first. */
export const myFigures = (): CreatureDoc[] => [...mine.values()];
export const isMine = (ref: string): boolean => mine.has(ownCreatureId(ref) ?? "");
/** The document a made reference names, when the page holds it. */
export const figureDoc = (ref: string): CreatureDoc | null => {
  const id = ownCreatureId(ref) ?? "";
  return mine.get(id) ?? others.get(id) ?? null;
};

/** Reads the account's figures and the look it wears. Inside Egg with no session of its own, Egg reads for it. */
export function loadMine(again = false): Promise<FiguresMine> {
  if (loaded && !again) return loaded;
  const p = (inEgg && !token ? ownApi<FiguresMine>("GET", "/figures/mine") : read<FiguresMine>("/figures/mine")).then((got) => {
    mine.clear();
    for (const doc of got.figures) hold(doc, true);
    told();
    return { figures: got.figures, look: creatureOf(got.look) };
  });
  loaded = p;
  p.catch(() => { if (loaded === p) loaded = null; });
  return p;
}

/**
 * Makes sure a made reference can be drawn: asks the network for its document once, and gives it to the shell when
 * it comes. Resolves with the document, or null when there is none.
 */
export function want(ref: string): Promise<CreatureDoc | null> {
  const id = ownCreatureId(ref);
  if (id === null || !isFigureId(id)) return Promise.resolve(null);
  const held = mine.get(id) ?? others.get(id);
  if (held) return Promise.resolve(held);
  let p = asked.get(id);
  if (!p) {
    // Clamped here too: what comes from the network is drawn, so it is held to the same bounds as what is kept.
    p = read<{ doc: CreatureDoc }>(`/figures/${id}`).then(({ doc }) => hold({ ...clampCreature(doc).doc, id }, false), () => null);
    asked.set(id, p);
  }
  return p;
}

/** Keeps a new figure for the account (a copy taken, or one from a file). It has no id until the network gives it one. */
export async function addFigure(doc: CreatureDoc): Promise<CreatureDoc> {
  const pictured = await withCreatureThumbnail(doc, OUTLINE);
  const kept = await ownApi<FigureKept>("POST", "/figures", { doc: { ...pictured, id: "" } });
  hold(kept.doc, true);
  told();
  return kept.doc;
}

export async function putFigure(doc: CreatureDoc): Promise<CreatureDoc> {
  const kept = await ownApi<FigureKept>("PUT", `/figures/${doc.id}`, { doc });
  hold(kept.doc, true);
  told();
  return kept.doc;
}

export async function removeFigure(id: string): Promise<void> {
  await ownApi<unknown>("DELETE", `/figures/${id}`);
  mine.delete(id);
  told();
}

/** Keeps the look with the account, so it follows the person to another browser. Quiet when it cannot. */
export function keepLook(look: string): void {
  void ownApi<unknown>("PUT", "/figures/look", { look }).catch(() => undefined);
}
