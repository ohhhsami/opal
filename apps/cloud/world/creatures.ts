// Which creature a person is in the world: one of Egg's ten species. A picture for each: Egg's own sculpted
// portrait (packages/shell, drawn once a species on a small canvas of its own and kept), over a small flat face
// that shows until the portrait is drawn, or for good where it cannot be. And the chip at the top of the panel that
// shows the person's creature and name and opens the choice of creature.
import type { Ctx } from "./ctx.ts";
import { creaturePortrait } from "./egg.ts";
import { el } from "./parts.ts";

/** The same ten as HATCHLING_SPECIES in @egg/schema, in the same order. */
export const SPECIES = ["chick", "puppy", "kitten", "duckling", "bunny", "penguin", "fox", "owl", "hamster", "bluebird"] as const;
export type Species = (typeof SPECIES)[number];
const KEY = "egg-world-look";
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
/** The creature someone is when they have chosen none: always the same one for the same name. */
export function speciesFor(seed: string): Species {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return SPECIES[h % SPECIES.length]!;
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
  const look = LOOKS[isSpecies(species) ? species : "chick"];
  const patch = !look.patch ? "" : species === "bluebird" ? `<path fill="${look.patch}" d="M12 36a15.5 15.5 0 0 0 24 0q-12-8-24 0z"/>` : `<ellipse fill="${look.patch}" cx="24" cy="${species === "penguin" || species === "owl" ? 30 : 33.5}" rx="${species === "penguin" || species === "owl" ? 11.5 : 9.5}" ry="${species === "penguin" || species === "owl" ? 10.5 : 7.5}"/>`;
  const whites = look.eyes ? `<circle fill="${look.eyes}" cx="18" cy="27" r="5"/><circle fill="${look.eyes}" cx="30" cy="27" r="5"/>` : "";
  const eyes = `<circle fill="${INK}" cx="18" cy="27" r="2.2"/><circle fill="${INK}" cx="30" cy="27" r="2.2"/><circle fill="#fff" cx="18.8" cy="26.2" r=".75"/><circle fill="#fff" cx="30.8" cy="26.2" r=".75"/>`;
  const nose = look.beak
    ? species === "duckling" ? `<ellipse fill="${look.beak}" cx="24" cy="33" rx="5.2" ry="2.8"/>` : `<path fill="${look.beak}" stroke="${look.beak}" stroke-width="1.4" stroke-linejoin="round" d="M21.6 31h4.8L24 34.4z"/>`
    : `<ellipse fill="${INK}" cx="24" cy="31.4" rx="1.9" ry="1.4"/><path fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round" d="M21.4 34.4q1.3 1.3 2.6 0q1.3 1.3 2.6 0"/>`;
  const blush = `<circle fill="#ff7fa6" opacity=".38" cx="12.6" cy="32" r="2.6"/><circle fill="#ff7fa6" opacity=".38" cx="35.4" cy="32" r="2.6"/>`;
  return `<svg viewBox="0 0 48 48" aria-hidden="true">${ears(look)}<circle fill="${look.body}" cx="24" cy="29" r="15.5"/>${patch}${whites}${eyes}${nose}${blush}</svg>`;
}

/**
 * Puts a creature's picture in a circle. The flat face is there at once; the sculpted portrait takes its place when
 * it has been drawn, unless the circle has been given another creature by then.
 */
export function paint(node: HTMLElement, species: string): void {
  const kind: Species = isSpecies(species) ? species : "chick";
  if (node.dataset.creature === kind) return;
  node.dataset.creature = kind;
  node.innerHTML = faceSvg(kind);
  void creaturePortrait(kind).then((url) => {
    if (node.dataset.creature !== kind) return;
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
export function face(species: string, tag: "span" | "button" = "span"): HTMLElement {
  const node = el(tag, "face", tag === "button" ? { type: "button" } : {});
  paint(node, species);
  return node;
}

function stored(): string {
  try { const look = localStorage.getItem(KEY); return isSpecies(look) ? look : ""; } catch { return ""; }
}

/**
 * The chip that says who the person is: their creature's face and their name. Pressing it opens the ten creatures;
 * choosing one sets `ctx.me.look`, keeps it for next time and tells the other parts with the `look` event.
 */
export function createMe(ctx: Ctx): { chip: HTMLButtonElement; name(value: string): void } {
  const picture = el("span", "face");
  const words = el("span", "me-name");
  const chip = el("button", "me", { type: "button", "aria-haspopup": "dialog", "aria-expanded": "false" }, picture, words);
  let who = "";
  const shown = (): Species => (isSpecies(ctx.me.look) ? ctx.me.look : speciesFor(who));
  const draw = (): void => {
    paint(picture, shown());
    chip.setAttribute("aria-label", `Creature: ${speciesName(shown())}`);
  };

  // What was chosen before is who the person is from the start. The others hear of it once they are all up.
  const kept = stored();
  if (kept) {
    ctx.me.look = kept;
    queueMicrotask(() => ctx.emit("look", { look: kept }));
  }
  ctx.on("look", draw);

  let pop: HTMLElement | null = null;
  const close = (): void => {
    if (!pop) return;
    pop.remove();
    pop = null;
    chip.setAttribute("aria-expanded", "false");
  };
  const choose = (species: Species): void => {
    ctx.me.look = species;
    try { localStorage.setItem(KEY, species); } catch { /* kept for this visit only */ }
    ctx.emit("look", { look: species });
    close();
    ctx.canvas.focus({ preventScroll: true });
  };
  const open = (): void => {
    const now = shown();
    const grid = el("div", "picker-grid", { role: "group", "aria-label": "Creature" }, ...SPECIES.map((species) => {
      const one = el("button", "picker-one", { type: "button", "aria-pressed": String(species === now) }, face(species), el("span", "", {}, speciesName(species)));
      one.addEventListener("click", () => choose(species));
      return one;
    }));
    pop = el("div", "picker glass", { role: "dialog", "aria-label": "Creature" }, grid);
    // Under the head of the panel the chip is in, edge to edge with it. A small window lays it along the bottom instead (panel.css).
    const r = chip.getBoundingClientRect();
    const left = chip.closest(".panel")?.getBoundingClientRect().left ?? r.left;
    pop.style.setProperty("--x", `${Math.round(Math.max(8, Math.min(innerWidth - 348, left)))}px`);
    pop.style.setProperty("--y", `${Math.round(r.bottom + 10)}px`);
    ctx.ui.append(pop);
    chip.setAttribute("aria-expanded", "true");
    (grid.querySelector<HTMLElement>('[aria-pressed="true"]') ?? grid.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
  };
  chip.addEventListener("click", () => (pop ? close() : open()));
  addEventListener("pointerdown", (e) => { if (pop && e.target instanceof Node && !pop.contains(e.target) && !chip.contains(e.target)) close(); }, true);
  ctx.onEscape(() => { if (!pop) return false; close(); chip.focus({ preventScroll: true }); return true; });

  draw();
  return { chip, name(value) { who = value; words.textContent = value; draw(); } };
}
