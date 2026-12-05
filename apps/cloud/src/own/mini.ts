// What a dome in the shared world shows of the world inside it (plan/36-own-worlds.md): its start scene, small.
// Blocks nearest the middle as boxes in their colours, the largest shapes, screens as panels. Pure.
import { OWN_MINI, type MiniBox, type OwnMini, type OwnScene, type Vec } from "@egg/schema/own-world";

const round = (n: number): number => (Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);
const vec = (v: Vec): Vec => [round(v[0]), round(v[1]), round(v[2])];
const colour = (c: unknown): string => (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : "#ffffff");
const fromMiddle = (at: Vec): number => Math.hypot(at[0], at[2]);
const volume = (size: Vec): number => Math.abs(size[0] * size[1] * size[2]);

/** Names one world's scene at one version: a page that holds this miniature is not sent it again. */
export const miniKey = (world: string, scene: string, version: number): string => `${world}.${scene}.${version}`;

export function miniOf(key: string, scene: OwnScene): OwnMini {
  const box = (e: { at: Vec; size: Vec; material: { color: string } }): MiniBox => ({ at: vec(e.at), size: vec(e.size), color: colour(e.material.color) });
  return {
    key,
    blocks: scene.blocks.filter((b) => !b.hidden).sort((a, b) => fromMiddle(a.at) - fromMiddle(b.at)).slice(0, OWN_MINI.blocks).map(box),
    shapes: scene.shapes.filter((s) => !s.hidden).sort((a, b) => volume(b.size) - volume(a.size)).slice(0, OWN_MINI.shapes).map((s) => ({ ...box(s), shape: s.shape, id: s.id, turn: vec(s.turn) })),
    screens: scene.screens.slice(0, OWN_MINI.screens).map((s) => ({ at: vec(s.at), size: vec(s.size), turn: s.facing === "fixed" ? round(s.turn[1]) : 0 })),
  };
}

/** Where the people inside are, in the world's own units: a dot each in its dome. */
export function dotsOf(people: Iterable<{ x: number; y: number; z: number; here: boolean; guest: boolean }>): Vec[] {
  const dots: Vec[] = [];
  for (const p of people) {
    if (!p.here || p.guest) continue;
    dots.push([round(p.x), round(p.y), round(p.z)]);
    if (dots.length >= OWN_MINI.dots) break;
  }
  return dots;
}
