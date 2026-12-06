// Which creatures there are (plan/37-creatures.md): Egg's one list (the ten of the room, the Monsters and the
// figures together) and those the page has been given as documents. A reference names one anywhere a creature is
// chosen; this turns it into a sculpture.
import { activeCreatureRef, BUILT_IN_ANIMALS, OWN_CREATURE, ownCreatureId } from "@egg/schema/creature";
import type { CreatureDoc, CreatureRef } from "@egg/schema/creature";
import { SPECIES, speciesFor } from "../../../types.ts";
import type { Species } from "../../../types.ts";
import { compileCreature } from "./compile.ts";
import { FIGURES } from "./figures/index.ts";
import type { Form } from "./form.ts";
import { MONSTERS } from "./monsters/index.ts";
import { dropSculpt, sculpt, sculptForm, sculptFrom } from "./sculpt.ts";
import type { SentSculpt, Sculpt } from "./sculpt.ts";

/** The lists a picker has: everything Egg brings, as one, and what was made for this owner. */
export type PackName = "Built-in" | "Yours";
/** Where a creature comes from, which is how it is sculpted: one of the ten, a Monster, a figure, or one that was made. */
export type Origin = "ten" | "monster" | "figure" | "made";
/** One creature as a picker shows it. `element` is a Monster's; `colour` is what it is from too far off to draw. */
export type PackEntry = { ref: CreatureRef; name: string; from: Origin; element?: string; colour?: string };
export type Pack = { name: PackName; creatures: PackEntry[] };

const owned = new Map<string, CreatureDoc>();
const watching = new Set<() => void>();
let version = 0;
/** Counts made creatures arriving and going, for a page that redraws when they do. */
export const creaturesVersion = (): number => version;
const isSpecies = (ref: string): ref is Species => (SPECIES as readonly string[]).includes(ref);

const BROUGHT: PackEntry[] = [
  ...BUILT_IN_ANIMALS.map((s): PackEntry => ({ ref: s, name: s[0]!.toUpperCase() + s.slice(1), from: "ten" })),
  ...Object.entries(MONSTERS).filter(([ref]) => activeCreatureRef(ref) === ref).map(([ref, m]): PackEntry => ({ ref, name: m.info.name, from: "monster", element: m.info.element, colour: m.info.colour })),
  ...Object.values(FIGURES).filter((d) => activeCreatureRef(d.id) === d.id).map((d): PackEntry => ({ ref: d.id, name: d.name || d.id, from: "figure", colour: d.body[0]?.colour })),
];

/** Both lists, in the order their tabs go. Egg is everything it brings: the ten, the Monsters, the figures. Yours holds what the page has been given. */
export function packs(): Pack[] {
  return [
    { name: "Built-in", creatures: BROUGHT },
    { name: "Yours", creatures: [...owned.values()].map((d) => ({ ref: OWN_CREATURE + d.id, name: d.name || d.id, from: "made" as const })) },
  ];
}

/**
 * Gives the page a made creature, so `own:<id>` means it from now on. The document is taken as clamped. Giving
 * the same id again replaces it: what is already standing keeps its old body until it is made again.
 */
export function registerCreature(doc: CreatureDoc): CreatureRef {
  const was = owned.get(doc.id);
  owned.set(doc.id, doc);
  if (was && was !== doc) dropCreature(was);
  version++;
  watching.forEach((fn) => fn());
  return OWN_CREATURE + doc.id;
}

export function forgetCreature(id: string): void {
  const doc = owned.get(id);
  if (!doc) return;
  owned.delete(id);
  dropCreature(doc);
  version++;
  watching.forEach((fn) => fn());
}

/** The document a reference names, when the page has it. */
export function ownedCreature(ref: CreatureRef): CreatureDoc | null {
  const id = ownCreatureId(ref);
  return id === null ? null : (owned.get(id) ?? null);
}

/** Told whenever a made creature arrives or goes, so what was drawn as a stand-in can be made again. */
export function onCreatures(fn: () => void): () => void {
  watching.add(fn);
  return () => void watching.delete(fn);
}

const FIGURE_REFS = Object.keys(FIGURES).filter((ref) => activeCreatureRef(ref) === ref);
const unchosen = new Map<string, CreatureRef>();
/** A number from text, well stirred, so texts that differ by a letter land far apart. */
function stirred(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * The body of a hatchling that never chose one (plan/37-creatures.md): one of the figures, the same every time
 * for the same seed, wherever it is drawn. Every figure is scored against the seed and the highest is it, so a
 * figure added to the list takes only the hatchlings it wins and every other stays who it was.
 */
export function figureFor(seed: string, among: readonly string[] = FIGURE_REFS): CreatureRef {
  const own = among === FIGURE_REFS;
  const kept = own ? unchosen.get(seed) : undefined;
  if (kept) return kept;
  let best = "", top = -1;
  for (const ref of among) {
    const score = stirred(`${ref}\n${seed}`);
    if (score > top || (score === top && ref < best)) { best = ref; top = score; }
  }
  if (!best) return speciesFor(seed);
  if (own) { if (unchosen.size > 2000) unchosen.clear(); unchosen.set(seed, best); }
  return best;
}

/**
 * What a reference comes to. `known` is false when it named nothing the page has: a made creature whose
 * document has not arrived, a name from nowhere, or no reference at all. Then `ref` is the figure the seed gives,
 * which is what a hatchling that never chose is.
 */
export type Resolved = { ref: CreatureRef; pack: PackName; from: Origin; known: boolean; doc?: CreatureDoc };

export function resolveCreature(ref: CreatureRef | null | undefined, seed?: string): Resolved {
  if (ref) {
    ref = activeCreatureRef(ref);
    if (isSpecies(ref)) return { ref, pack: "Built-in", from: "ten", known: true };
    if (Object.hasOwn(MONSTERS, ref)) return { ref, pack: "Built-in", from: "monster", known: true };
    if (Object.hasOwn(FIGURES, ref)) return { ref, pack: "Built-in", from: "figure", known: true, doc: FIGURES[ref]! };
    const doc = ownedCreature(ref);
    if (doc) return { ref, pack: "Yours", from: "made", known: true, doc };
  }
  const stand = figureFor(seed ?? ref ?? "");
  const doc = FIGURES[stand];
  return doc ? { ref: stand, pack: "Built-in", from: "figure", known: false, doc } : { ref: stand, pack: "Built-in", from: "ten", known: false };
}

const forms = new Map<string, Form>();
const monsters = new Map<string, Sculpt>();
const made = new WeakMap<CreatureDoc, Sculpt>();
const compiled = new WeakMap<CreatureDoc, Form>();
const grown = (stage: number): number => Math.min(4, Math.max(1, Math.round(stage)));

/** A creature's form at a stage: a Monster has one for each, the others one for all. */
export function formOf(what: Resolved | CreatureDoc, stage: number): Form {
  const doc = "pack" in what ? what.doc : what;
  if (doc) {
    let form = compiled.get(doc);
    if (!form) compiled.set(doc, (form = compileCreature(doc)));
    return form;
  }
  const { ref, from } = what as Resolved;
  if (from === "ten") return sculpt(ref as Species).form;
  const key = `${ref}@${grown(stage)}`;
  let form = forms.get(key);
  if (!form) forms.set(key, (form = MONSTERS[ref]!.form(grown(stage))));
  return form;
}

/**
 * A creature's sculpture at a stage, made the first time it is needed and shared after: by reference for the
 * ten, by reference and stage for a Monster, by the document itself for a made one.
 */
export function sculptCreature(what: Resolved | CreatureDoc, stage: number): Sculpt {
  const doc = "pack" in what ? what.doc : what;
  if (doc) {
    let s = made.get(doc);
    if (!s) made.set(doc, (s = sculptForm(formOf(doc, stage))));
    return s;
  }
  const { ref, from } = what as Resolved;
  if (from === "ten") return sculpt(ref as Species);
  const key = `${ref}@${grown(stage)}`;
  let s = monsters.get(key);
  if (!s) monsters.set(key, (s = sculptForm(formOf(what, stage))));
  return s;
}

/** Whether a creature's sculpture is made already, so that making its body sculpts nothing. */
export function sculptKept(what: Resolved, stage: number): boolean {
  if (what.doc) return made.has(what.doc);
  return what.from === "ten" || monsters.has(`${what.ref}@${grown(stage)}`);
}

/** Keeps a sculpture whose shapes were made on another thread (`sendSculpt`), as if it had been made here. */
export function keepSculpt(what: Resolved, stage: number, sent: SentSculpt): Sculpt {
  const s = sculptFrom(formOf(what, stage), sent);
  if (what.doc) made.set(what.doc, s);
  else monsters.set(`${what.ref}@${grown(stage)}`, s);
  return s;
}

/** Gives back the sculpture of a document nothing shows any more, as a preview does each time it is written again. */
export function dropCreature(doc: CreatureDoc): void {
  const s = made.get(doc);
  if (s) dropSculpt(s);
  made.delete(doc);
  compiled.delete(doc);
}
