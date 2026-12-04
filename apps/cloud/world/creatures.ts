// Which creature a person is in the world: any creature's reference (plan/37-creatures.md): one of Egg's ten, a
// Monster, or a figure someone made (`own:<id>`). A picture for each: Egg's own sculpted portrait (packages/shell,
// drawn once on a small canvas of its own and kept), over a small flat face that shows until the portrait is drawn,
// or for good where it cannot be. A made figure's picture is in the outline look, as it is drawn in the world.
import { activeCreatureRef, BUILT_IN_ANIMALS, type CreatureDoc } from "@egg/schema/creature";
import { creatureOf } from "@egg/schema/world";
import { OUTLINE, creaturePortrait, packs } from "./egg.ts";
import { figureDoc, want } from "./figures.ts";
import { el } from "./parts.ts";

/** The same ten as HATCHLING_SPECIES in @egg/schema, in the same order. */
export const SPECIES = ["chick", "puppy", "kitten", "duckling", "bunny", "penguin", "fox", "owl", "hamster", "bluebird"] as const;
export type Species = (typeof SPECIES)[number];
const INK = "#2a2350";

type Ears = "none" | "crest" | "point" | "long" | "round" | "flop" | "tuft";
type Look = { body: string; patch?: string; ears: Ears; ear?: string; beak?: string; eyes?: string };
const LOOKS: Record<Species, Look> = {
  chick: { body: "#ffd84d", ears: "crest", beak: "#ff9548" },
  puppy: { body: "#dba36a", patch: "#f8e7cf", ears: "flop", ear: "#b97a45" },
  kitten: { body: "#f9b877", patch: "#fff1dd", ears: "point", ear: "#ffc9d6" },
  duckling: { body: "#ffe78f", ears: "none", beak: "#ff9548" },
  bunny: { body: "#efe9ff", patch: "#ffffff", ears: "long", ear: "#ffc2d8" },
  penguin: { body: "#3f4589", patch: "#ffffff", ears: "none", beak: "#ffb03b" },
  fox: { body: "#ff8a4c", patch: "#ffffff", ears: "point", ear: "#4a2a3a" },
  owl: { body: "#8f72f2", patch: "#d9ccff", ears: "tuft", beak: "#ffcf4a", eyes: "#ffffff" },
  hamster: { body: "#f6c595", patch: "#fff3e2", ears: "round", ear: "#ffb7c4" },
  bluebird: { body: "#4aa8ff", patch: "#ffa56f", ears: "crest", beak: "#ff9548" },
};

export const isSpecies = (value: unknown): value is Species => typeof value === "string" && (SPECIES as readonly string[]).includes(value);
export const speciesName = (species: string): string => species.charAt(0).toUpperCase() + species.slice(1);
/** One of the ten by a name, always the same one: the face shown while a made figure is on its way. */
export function speciesFor(seed: string): Species {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return BUILT_IN_ANIMALS[h % BUILT_IN_ANIMALS.length]!;
}

const mirrored = (d: (side: 1 | -1) => string): string => d(1) + d(-1);
function ears(look: Look): string {
  const inner = look.ear ?? look.body;
  const x = (side: number, at: number): number => 24 + side * at;
  switch (look.ears) {
    case "point": return mirrored((s) => `<path fill="${look.body}" d="M${x(s, -15)} 21L${x(s, -13)} 5L${x(s, -3)} 14Z"/><path fill="${inner}" d="M${x(s, -12.5)} 16.5L${x(s, -11.6)} 9.5L${x(s, -7)} 13.6Z"/>`);
    case "long": return mirrored((s) => `<ellipse fill="${look.body}" cx="${x(s, -7)}" cy="11" rx="4.6" ry="10.5" transform="rotate(${s * -8} ${x(s, -7)} 11)"/><ellipse fill="${inner}" cx="${x(s, -7)}" cy="11.5" rx="2" ry="7" transform="rotate(${s * -8} ${x(s, -7)} 11)"/>`);
    case "round": return mirrored((s) => `<circle fill="${look.body}" cx="${x(s, -13)}" cy="15.5" r="5.6"/><circle fill="${inner}" cx="${x(s, -13)}" cy="15.5" r="2.8"/>`);
    case "flop": return mirrored((s) => `<ellipse fill="${inner}" cx="${x(s, -15)}" cy="26" rx="4.8" ry="9" transform="rotate(${s * 14} ${x(s, -15)} 26)"/>`);
    case "tuft": return mirrored((s) => `<path fill="${look.body}" d="M${x(s, -15)} 20L${x(s, -14)} 8L${x(s, -6)} 14Z"/>`);
    case "crest": return `<path fill="${look.body}" d="M22 15q-3.5-7 1.5-11q.5 4 4.5 5.5q-2 1-3 5.5z"/>`;
    default: return "";
  }
}

/** A species' face as markup. The page's own drawing, by name: nothing anyone typed goes in. */
export function faceSvg(species: string): string {
  const look = LOOKS[isSpecies(species) ? species : "hamster"];
  const patch = !look.patch ? "" : species === "bluebird" ? `<path fill="${look.patch}" d="M12 36a15.5 15.5 0 0 0 24 0q-12-8-24 0z"/>` : `<ellipse fill="${look.patch}" cx="24" cy="${species === "penguin" || species === "owl" ? 30 : 33.5}" rx="${species === "penguin" || species === "owl" ? 11.5 : 9.5}" ry="${species === "penguin" || species === "owl" ? 10.5 : 7.5}"/>`;
  const whites = look.eyes ? `<circle fill="${look.eyes}" cx="18" cy="27" r="5"/><circle fill="${look.eyes}" cx="30" cy="27" r="5"/>` : "";
  const eyes = `<circle fill="${INK}" cx="18" cy="27" r="2.2"/><circle fill="${INK}" cx="30" cy="27" r="2.2"/><circle fill="#fff" cx="18.8" cy="26.2" r=".75"/><circle fill="#fff" cx="30.8" cy="26.2" r=".75"/>`;
  const nose = look.beak
    ? species === "duckling" ? `<ellipse fill="${look.beak}" cx="24" cy="33" rx="5.2" ry="2.8"/>` : `<path fill="${look.beak}" stroke="${look.beak}" stroke-width="1.4" stroke-linejoin="round" d="M21.6 31h4.8L24 34.4z"/>`
    : `<ellipse fill="${INK}" cx="24" cy="31.4" rx="1.9" ry="1.4"/><path fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round" d="M21.4 34.4q1.3 1.3 2.6 0q1.3 1.3 2.6 0"/>`;
  const blush = `<circle fill="#ff7fa6" opacity=".38" cx="12.6" cy="32" r="2.6"/><circle fill="#ff7fa6" opacity=".38" cx="35.4" cy="32" r="2.6"/>`;
  return `<svg viewBox="0 0 48 48" aria-hidden="true">${ears(look)}<circle fill="${look.body}" cx="24" cy="29" r="15.5"/>${patch}${whites}${eyes}${nose}${blush}</svg>`;
}

export const isMade = (ref: string): boolean => ref.startsWith("own:");
/** The creature a person is: the reference they wear when it names one there is, else the figure their name gives them. */
export function refFor(look: unknown, seed: string): string {
  const ref = activeCreatureRef(creatureOf(look));
  return ref && (isSpecies(ref) || isMade(ref) || brought(ref)) ? ref : unchosen(seed);
}
/**
 * Who a person is in the world when they have chosen nobody: a figure, always the same one for the same name. The
 * line means a person (plan/38-figure-look.md); the ten stay Egg's own, for whoever picks one.
 */
export function unchosen(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const figures = figureRefs();
  return figures[h % figures.length]!;
}

let known: Map<string, { name: string; colour: string }> | null = null;
/** The name and colour of a Monster or a figure of Egg's list, when the reference is one. The ten have faces of their own. */
export function brought(ref: string): { name: string; colour: string } | null {
  known ??= new Map(packs()[0]!.creatures.filter((c) => c.from !== "ten").map((c) => [c.ref, { name: c.name, colour: c.colour ?? "#ffc94d" }]));
  return known.get(ref) ?? null;
}
/** The figures of Egg's list: the drawn bodies of every kind, who are most of who is about in the world. */
export const figureRefs = (): string[] => packs()[0]!.creatures.filter((c) => c.from === "figure").map((c) => c.ref);
/** The others of Egg's list: the ten and the Monsters. */
export const animalRefs = (): string[] => packs()[0]!.creatures.filter((c) => c.from !== "figure").map((c) => c.ref);
/**
 * Who someone about in the world is, when nobody chose: the `i`th of a party numbered `n`. A figure `share` times
 * in `of`, else one of the ten or a Monster; no two of a party the same.
 */
export function castOf(n: number, i: number, share = 5, of = 6): string {
  const from = (n + i * 5) % of < share ? figureRefs() : animalRefs();
  return from[(n + i * 7) % from.length]!;
}
/** Which list a reference is from, as the picker's tabs name them. */
export const packOf = (ref: string): "Built-in" | "Yours" => (isMade(ref) ? "Yours" : "Built-in");
/** What a creature is called. A made one the page does not hold yet is "Figure". */
export function creatureName(ref: string): string {
  if (isSpecies(ref)) return speciesName(ref);
  if (isMade(ref)) return figureDoc(ref)?.name || "Figure";
  return brought(ref)?.name ?? speciesName(ref);
}

const serials = new WeakMap<CreatureDoc, number>();
let serial = 0;
const serialOf = (doc: CreatureDoc): number => {
  let n = serials.get(doc);
  if (n === undefined) serials.set(doc, (n = ++serial));
  return n;
};
/** A plain disc in a creature's colour: what shows of a Monster or a made figure until its portrait is drawn. */
const disc = (colour: string): string => `<svg viewBox="0 0 48 48" aria-hidden="true"><circle fill="${/^#[0-9a-fA-F]{3,8}$/.test(colour) ? colour : "#ffc94d"}" cx="24" cy="29" r="15.5"/></svg>`;

/**
 * Puts a creature's picture in a circle. A face or a disc is there at once; the sculpted portrait takes its place
 * when it has been drawn, unless the circle has been given another creature by then. A made figure the page does
 * not hold is asked for, and shows its stand-in until it comes.
 */
export function paint(node: HTMLElement, look: string, seed = ""): void {
  const ref = refFor(look, seed);
  const doc = isMade(ref) ? figureDoc(ref) : null;
  const key = doc ? `${ref}#${serialOf(doc)}` : ref;
  if (node.dataset.creature === key) return;
  node.dataset.creature = key;
  let drawn: Promise<string>;
  if (isSpecies(ref)) {
    node.innerHTML = faceSvg(ref);
    drawn = creaturePortrait(ref);
  } else if (doc) {
    node.innerHTML = disc(doc.body[0]?.colour ?? "#ffc94d");
    drawn = creaturePortrait(doc, OUTLINE);
  } else if (isMade(ref)) {
    // Not held yet: the stand-in's face, and the figure once it comes.
    const stand = speciesFor(seed || ref);
    node.innerHTML = faceSvg(stand);
    void want(ref).then((got) => { if (got && node.dataset.creature === key) paint(node, ref, seed); });
    drawn = creaturePortrait(stand);
  } else {
    node.innerHTML = disc(brought(ref)?.colour ?? "#ffc94d");
    drawn = creaturePortrait(ref);
  }
  void drawn.then((url) => {
    if (node.dataset.creature !== key) return;
    const picture = new Image();
    picture.alt = "";
    picture.decoding = "async";
    picture.draggable = false;
    // The portrait shows the whole creature with air round it: it is drawn a little large, and the circle cuts it.
    picture.style.cssText = "display:block;width:124%;height:124%;margin:-8% -12% -16%;max-width:none;object-fit:contain;pointer-events:none";
    picture.src = url;
    node.style.overflow = "hidden";
    node.replaceChildren(picture);
  }).catch(() => undefined);
}

/** A creature's picture in a circle. */
export function face(look: string, tag: "span" | "button" = "span", seed = ""): HTMLElement {
  const node = el(tag, "face", tag === "button" ? { type: "button" } : {});
  paint(node, look, seed);
  return node;
}
