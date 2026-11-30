// Build's six tools and the few ready kinds each one places (plan/36-own-worlds.md), where a click would put one,
// and the ghost that shows it. A block goes into the space the pointed face looks into, on the block grid. Anything
// else stands on what is pointed at, in the middle of the block under the pointer; a flat thing pointed at a wall
// goes on the wall, facing out of it.
import * as THREE from "three";
import type { Block, OwnScene, Rule, Screen, Shape, Spawn, Vec, Words, Zone } from "@egg/schema/own-world";
import { STYLE } from "../config.ts";
import type { Ctx } from "../ctx.ts";
import type { IconName } from "../icon-paths.ts";
import type { Hit } from "./drawn.ts";
import { bodySize, frameOf, freshId, round4, type Box, type Entity, type Kind, type V3 } from "./model.ts";
import { besideFace, blockMiddle, gridBlock, heightIn, inside, taken } from "./snap.ts";
import { discard } from "./things.ts";

export type ToolId = "block" | "shape" | "spawn" | "screen" | "text" | "zone";
type Fresh<T> = Omit<T, "id" | "at">;
/** A ready kind: what it makes, and a rule that comes with it if any. `lift` raises it off what it stands on. */
export type Preset = { name: string; make: () => Fresh<Entity>; lift?: number; rule?: (id: string) => Omit<Rule, "id"> };
export type Tool = { id: ToolId; kind: Kind; label: string; icon: IconName; presets: Preset[] };

const [pink, cyan, yellow, green, orange, sky] = STYLE.accents;
const plain = (color: string, texture: Block["material"]["texture"] = "none") => ({ color, texture, glow: 0 });
const block = (size: Vec, material: Block["material"]): Fresh<Block> => ({ size, material, hidden: false });
const shape = (kind: Shape["shape"], size: Vec, material: Shape["material"], more: Partial<Shape> = {}): Fresh<Shape> => ({ shape: kind, turn: [0, 0, 0], size, material, solid: kind !== "panel", carries: false, facing: "fixed", hidden: false, ...more });
const body = (label: string, color: string, jump: boolean): Fresh<Spawn> => ({ label, turn: 0, scale: 5, color, jump, view: "third" });
const page = (size: Vec, html: string): Fresh<Screen> => ({ turn: [0, 0, 0], size, html, state: {}, facing: "fixed" });
const say = (value: string, size: number): Fresh<Words> => ({ value, turn: [0, 0, 0], size, color: STYLE.ink, facing: "billboard" });
const zone = (label: string, size: Vec): Fresh<Zone> => ({ label, size });

export const TOOLS: Tool[] = [
  { id: "block", kind: "block", label: "Block", icon: "cube", presets: [
    { name: "Grass", make: () => block([5, 5, 5], plain(green, "grass")) },
    { name: "Wall", make: () => block([5, 10, 5], plain(STYLE.white, "wall")) },
    { name: "Stone", make: () => block([5, 5, 5], plain(sky, "stone")) },
    { name: "Step", make: () => block([5, 2.5, 5], plain(yellow, "wood")) },
  ] },
  { id: "shape", kind: "shape", label: "Shape", icon: "layers", presets: [
    { name: "Box", make: () => shape("box", [5, 5, 5], plain(sky)) },
    { name: "Ball", make: () => shape("sphere", [5, 5, 5], plain(pink)) },
    { name: "Ramp", make: () => shape("box", [5, 1, 12], plain(yellow, "wood"), { turn: [-0.42, 0, 0], carries: true }), lift: 2 },
    { name: "Platform", make: () => shape("box", [12, 1.6, 7], plain(cyan, "metal"), { carries: true }), rule: (id) => ({ when: "scene_start", do: "move_platform", from: null, to: id, key: null, afterMs: 0, delta: [10, 0, 10], ms: 3000, loop: "pingpong" }) },
    { name: "Panel", make: () => shape("panel", [8, 4.5, 0.1], plain(STYLE.white)) },
    { name: "Wide panel", make: () => shape("panel", [12, 5, 0.1], plain(STYLE.white)) },
  ] },
  { id: "spawn", kind: "spawn", label: "Player", icon: "person", presets: [
    { name: "Walks", make: () => body("Player", orange, false) },
    { name: "Jumps", make: () => body("Player", cyan, true) },
  ] },
  { id: "screen", kind: "screen", label: "Screen", icon: "screen", presets: [
    { name: "Screen", make: () => page([8, 4.5, 0.2], '<div style="padding:48px"><h1 style="font-size:96px;margin:0">Hello</h1></div>') },
    { name: "Banner", make: () => page([12, 4, 0.2], '<div style="height:100%;display:grid;place-items:center"><h1 style="font-size:120px;margin:0">Banner</h1></div>'), lift: 6 },
  ] },
  { id: "text", kind: "text", label: "Words", icon: "text", presets: [
    { name: "Label", make: () => say("Welcome", 1), lift: 3 },
    { name: "Title", make: () => say("Title", 2), lift: 6 },
  ] },
  { id: "zone", kind: "zone", label: "Zone", icon: "flag", presets: [
    { name: "Zone", make: () => zone("Zone", [5, 5, 5]) },
    { name: "Gate", make: () => zone("Gate", [10, 10, 3]) },
  ] },
];
export const toolOf = (id: ToolId): Tool => TOOLS.find((t) => t.id === id)!;

/** Where a click would put a thing: its middle, its turn round y if it is put on a wall, and whether it may go there. */
export type Place = { at: Vec; turnY: number | null; size: V3; ok: boolean };

export function placeFor(tool: Tool, preset: Preset, hit: Hit, scene: OwnScene, box: Box): Place {
  const made = { id: "", at: [0, 0, 0] as Vec, ...preset.make() } as Entity;
  const frame = frameOf(tool.kind, made)!;
  const size = frame.size;
  if (tool.kind === "block") {
    const b = made as Block;
    const at = hit.ref ? besideFace(hit.point, hit.normal, b.size, box) : gridBlock([hit.point.x, b.size[1] / 2, hit.point.z], b.size, box);
    return { at, turnY: null, size, ok: !taken(at, b.size, scene.blocks) };
  }
  const flat = tool.kind === "screen" || tool.kind === "text" || (tool.kind === "shape" && (made as Shape).shape === "panel");
  // On the side of something: a flat thing goes on that side, looking out of it.
  if (hit.ref && flat && Math.abs(hit.normal.y) < 0.5) {
    const n = new THREE.Vector3(hit.normal.x, 0, hit.normal.z).normalize();
    const out = size.z / 2 + 0.05;
    return { at: [round4(hit.point.x + n.x * out), heightIn(hit.point.y, size.y, box.maxY), round4(hit.point.z + n.z * out)], turnY: round4(Math.atan2(n.x, n.z)), size, ok: true };
  }
  const base = hit.ref && hit.normal.y > 0.5 ? hit.point.y : 0;
  // A turned thing stands as tall as its turn makes it.
  const tall = tool.kind === "spawn" ? bodySize((made as Spawn).scale).y : size.y;
  const at: Vec = [blockMiddle(hit.point.x, size.x, box.minX, box.maxX), round4(base + tall / 2 + (preset.lift ?? 0)), blockMiddle(hit.point.z, size.z, box.minZ, box.maxZ)];
  return { at: inside(at, size, box), turnY: null, size, ok: true };
}

/** The thing a click makes, named so that nothing else has its name, and the rule that comes with it. */
export function makeFor(tool: Tool, preset: Preset, place: Place, scene: OwnScene): { entity: Entity; rule: Rule | null } {
  const id = freshId(scene, tool.kind);
  const entity = { id, at: place.at, ...preset.make() } as Entity;
  if (place.turnY !== null) {
    if (tool.kind === "spawn") (entity as Spawn).turn = place.turnY;
    else if ("turn" in entity) { (entity as Shape).turn = [0, place.turnY, 0]; (entity as Shape).facing = "fixed"; }
  }
  if (tool.kind === "spawn") (entity as Spawn).label = `Player ${scene.spawns.length + 1}`;
  const rule = preset.rule ? { id: freshId(scene, "rule"), ...preset.rule(id) } : null;
  return { entity, rule };
}

/** The ghost of what a click will place: a see-through box of its size with its edges drawn. Pink where it may not go. */
export function createGhost(ctx: Ctx) {
  const group = new THREE.Group();
  group.visible = false;
  ctx.layers.effects.add(group);
  let drawn = "";
  return {
    show(place: Place): void {
      const key = `${place.size.x},${place.size.y},${place.size.z},${place.ok}`;
      if (key !== drawn) {
        drawn = key;
        for (const child of [...group.children]) discard(child);
        const colour = place.ok ? STYLE.accents[3] : STYLE.accents[0];
        const box = new THREE.BoxGeometry(place.size.x, place.size.y, place.size.z);
        const fill = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: place.ok ? 0.2 : 0.14, depthWrite: false, fog: false, side: THREE.DoubleSide }));
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity: place.ok ? 0.7 : 0.9, fog: false }));
        group.add(fill, edges);
      }
      group.position.set(...place.at);
      group.rotation.set(0, place.turnY ?? 0, 0);
      group.visible = true;
    },
    hide(): void { group.visible = false; },
  };
}
