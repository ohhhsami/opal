// A scene as the world keeps it (plan/36-own-worlds.md). Whatever is written is brought into line, never thrown back:
// numbers into range, lists cut to their most, unknown fields dropped. Only a rule with an unknown `when` or `do` is
// refused, said by its place in the list. Pure: the object, the tests and a second pass over its own output all agree.
import {
  BLOCK, LIGHTS, OWN_LIMITS, OWN_TEMPLATES, RULE_DOS, RULE_WHENS, SHAPES, SKIES, VIEWS,
  type Block, type Effect, type OwnKind, type OwnScene, type OwnSize, type Rule, type RuleDo, type RuleWhen, type SceneProblem,
  type Screen, type Shape, type Spawn, type Words, type Zone,
} from "@egg/schema/own-world";
import { bagOf, cleanHtml, colour, facing, flag, isSlug, material, num, oneOf, place, plain, plainState, size3, someMaterial, turn1, turn3, words, type Bag } from "./clean.ts";

export type Normalised = { scene: OwnScene; problems: SceneProblem[]; refused: boolean };
type ListKey = "blocks" | "shapes" | "screens" | "texts" | "spawns" | "zones" | "effects" | "rules";

/** Colours a thing has when none was written. The world is white: these are its accents. */
const TINT = { block: "#d8ecff", shape: "#7ed7ff", words: "#24336d", spawn: "#ff9548", effect: "#ff4fa8" };
/** A body's middle when it stands on the floor: 1.8 high at scale 5. */
const STANDING = 4.5;
/** Problems said back for one scene. A scene with more is still kept; the rest are not listed. */
const MOST_PROBLEMS = 60;
const show = (v: unknown): string => (typeof v === "string" ? `"${v.slice(0, 40)}"` : v === undefined ? "nothing" : String(JSON.stringify(v) ?? typeof v).slice(0, 40));

export function normaliseScene(input: unknown): Normalised {
  const doc = bagOf(input) ?? {};
  const problems: SceneProblem[] = [];
  let refused = false;
  const note = (where: string, message: string, always = false): void => { if (always || problems.length < MOST_PROBLEMS) problems.push({ where, message }); };

  // Ids are one set for the whole scene: the shared state names a thing by its id alone.
  const used = new Set<string>();
  const nextAfter = new Map<string, number>();
  const renamed = new Map<string, string>();
  const idFor = (kind: string, given: unknown, index: number, where: string): string => {
    let id = isSlug(given) ? given : `${kind}-${index + 1}`;
    if (used.has(id)) {
      const base = id.slice(0, 42);
      let n = nextAfter.get(base) ?? 2;
      while (used.has(`${base}-${n}`)) n += 1;
      nextAfter.set(base, n + 1);
      id = `${base}-${n}`;
    }
    used.add(id);
    const written = given !== undefined && given !== null && given !== "";
    if (written && id !== given) note(`${where}.id`, `Named ${id}`);
    if (typeof given === "string" && given && !renamed.has(given)) renamed.set(given, id);
    return id;
  };
  /** What a rule or an effect points at, by the id it has now. */
  const ref = (v: unknown): string | null => (typeof v === "string" && v ? renamed.get(v) ?? (isSlug(v) ? v : null) : null);

  function list<T extends { id: string }>(key: ListKey, kind: string, make: (o: Bag, index: number, where: string) => Omit<T, "id"> | null): T[] {
    const written = Array.isArray(doc[key]) ? (doc[key] as unknown[]) : [];
    const most = OWN_LIMITS[key];
    if (written.length > most) note(key, `${written.length} written, the first ${most} kept`);
    const out: T[] = [];
    written.slice(0, most).forEach((entry, index) => {
      const where = `${key}[${index}]`;
      const o = bagOf(entry);
      if (!o) return note(where, "Left out: not an object");
      const made = make(o, index, where);
      if (made) out.push({ id: idFor(kind, o.id, index, where), ...made } as T);
    });
    return out;
  }

  const settings = bagOf(doc.settings) ?? {};
  const blocks = list<Block>("blocks", "block", (o) => ({
    at: place(o.at, [0, 0, 0]), size: size3(o.size, [BLOCK, BLOCK, BLOCK]), material: material(o.material, TINT.block), hidden: flag(o.hidden, false),
  }));
  const shapes = list<Shape>("shapes", "shape", (o) => {
    const shape = oneOf(o.shape, SHAPES, "box");
    const flat = shape === "panel" || shape === "plane";
    return {
      shape, at: place(o.at, [0, 1, 0]), turn: turn3(o.turn), size: size3(o.size, flat ? [4, 2.25, 0.1] : [1, 1, 1]), material: material(o.material, TINT.shape),
      solid: flag(o.solid, !flat), carries: o.carries === true, facing: facing(o.facing), hidden: flag(o.hidden, false),
    };
  });
  const screens = list<Screen>("screens", "screen", (o) => ({
    at: place(o.at, [0, 2, 0]), turn: turn3(o.turn), size: size3(o.size, [4, 2.25, 0.2]), html: cleanHtml(o.html), state: plainState(o.state), facing: facing(o.facing),
  }));
  const texts = list<Words>("texts", "text", (o, index) => ({
    value: words(o.value ?? o.text, OWN_LIMITS.text) || `Text ${index + 1}`, at: place(o.at, [0, 2, 0]), turn: turn3(o.turn), size: num(o.size, 0.2, 8, 1),
    color: colour(o.color, TINT.words), facing: facing(o.facing),
  }));
  const spawns = list<Spawn>("spawns", "spawn", (o, index) => ({
    label: words(o.label, OWN_LIMITS.label) || `Player ${index + 1}`, at: place(o.at, [0, STANDING, 0]), turn: turn1(o.turn), scale: num(o.scale, 0.25, 12, 5),
    color: colour(o.color, TINT.spawn), jump: flag(o.jump, false), view: oneOf(o.view, VIEWS, oneOf(settings.view, VIEWS, "third")),
  }));
  const zones = list<Zone>("zones", "zone", (o, index) => ({
    label: words(o.label, OWN_LIMITS.label) || `Zone ${index + 1}`, at: place(o.at, [0, 0.5, 0]), size: size3(o.size, [2, 2, 2]),
  }));
  const effects = list<Effect>("effects", "effect", (o) => ({
    effect: oneOf(o.effect, ["sparkles", "trail"] as const, "sparkles"), target: ref(o.target) ?? "", color: colour(o.color, TINT.effect), on: flag(o.on, true),
  }));
  const rules = list<Rule>("rules", "rule", (o, index, where) => {
    const knownWhen = RULE_WHENS.includes(o.when as RuleWhen);
    const knownDo = RULE_DOS.includes(o.do as RuleDo);
    if (!knownWhen) note(`${where}.when`, `Rule ${index + 1}: ${show(o.when)} is not a when. One of ${RULE_WHENS.join(", ")}`, true);
    if (!knownDo) note(`${where}.do`, `Rule ${index + 1}: ${show(o.do)} is not a do. One of ${RULE_DOS.join(", ")}`, true);
    if (!knownWhen || !knownDo) { refused = true; return null; }
    const rule: Omit<Rule, "id"> = {
      when: o.when as RuleWhen, do: o.do as RuleDo, from: ref(o.from), to: ref(o.to),
      key: typeof o.key === "string" && o.key ? o.key.toLowerCase().slice(0, 24) : null, afterMs: num(o.afterMs, 0, 600_000, 0, 0),
    };
    // Only what its `do` reads is kept, and each of those is always there.
    switch (rule.do) {
      case "push": rule.force = place(o.force, [0, 0, 0]); break;
      case "teleport": rule.at = place(o.at, [0, STANDING, 0]); break;
      case "move_platform":
        rule.delta = place(o.delta, [0, 0, 0]);
        rule.ms = num(o.ms, 1, 600_000, 3000, 0);
        rule.loop = oneOf(o.loop, ["once", "pingpong", "loop"] as const, "pingpong");
        break;
      case "set_material": rule.material = someMaterial(o.material); break;
      case "set_visible": rule.visible = flag(o.visible, true); break;
      case "toggle_effect": if (typeof o.on === "boolean") rule.on = o.on; break;
      case "set_text": rule.text = words(o.text, OWN_LIMITS.text); break;
      case "set_screen_state": rule.path = words(o.path, 120); rule.value = plain(o.value); break;
      case "switch_scene": case "start_scene": break;
    }
    return rule;
  });

  const scene: OwnScene = {
    settings: {
      gravity: num(settings.gravity, -40, 40, -9.8), sky: oneOf(settings.sky, SKIES, "blank"), light: oneOf(settings.light, LIGHTS, "even"),
      view: oneOf(settings.view, VIEWS, "third"), startOnReady: settings.startOnReady !== false,
    },
    blocks, shapes, screens, texts, spawns, zones, effects, rules,
  };
  return { scene, problems, refused };
}

/** Width, length and height of a kind of world at a size, in units. */
export function sizeOf(kind: OwnKind, size: OwnSize): { width: number; length: number; height: number } {
  const [width, length, height] = OWN_TEMPLATES[kind][size];
  return { width, length, height };
}

const FLOOR: Record<OwnKind, { color: string; texture: "floor" | "grass" | "wood" }> = {
  room: { color: "#f1f6ff", texture: "floor" }, field: { color: "#d2f2c4", texture: "grass" }, board: { color: "#ffeccb", texture: "wood" },
};

/**
 * Somewhere to stand: a floor that reaches the world's edges and one body standing in the middle of it.
 * A field is under a day sky; a board is looked at from above.
 *
 * Where things are, for everyone who reads or writes a scene: a world's width, length and height are in units, as
 * everything in a scene is (a block is BLOCK units). The world's middle is x 0, z 0. x runs from -width / 2 to
 * width / 2, z from -length / 2 to length / 2, y from 0 up to height. A thing's `at` is its middle. So the floor is
 * one block thick with its top at y 0, and its middle is half a block below.
 */
export function emptyScene(kind: OwnKind, width: number, length: number): OwnScene {
  const view = kind === "board" ? "top" : "third";
  return normaliseScene({
    settings: { sky: kind === "field" ? "day" : "blank", view },
    blocks: [{ id: "floor", at: [0, -BLOCK / 2, 0], size: [width, BLOCK, length], material: FLOOR[kind] }],
    spawns: [{ id: "player-1", label: "Player 1", at: [0, STANDING, 0], view }],
  }).scene;
}

/** How large a scene is as it is kept, in bytes. */
export const sceneBytes = (scene: OwnScene): number => new TextEncoder().encode(JSON.stringify(scene)).length;
