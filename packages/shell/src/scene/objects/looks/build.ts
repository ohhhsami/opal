// What a flat part's mesh is built from (plan/38-figure-look.md): each point's place, colour, the way out for the
// line, which copy of a trail it belongs to, and which picture of several (-1 for every one).
import { BufferAttribute, BufferGeometry, Color } from "three/webgpu";
import type { P2 } from "./shapes.ts";

export type Build = { position: number[]; colour: number[]; hull: number[]; copy: number[]; frame: number[]; index: number[]; penAcross?: number[] };
/** Where a shape goes on the card: its middle, how it is turned, how much smaller, which copy and which picture it is. */
export type Place = { x: number; y: number; z: number; turn: number; scale: number; copy: number; frame?: number; mark?: boolean };

export const building = (): Build => ({ position: [], colour: [], hull: [], copy: [], frame: [], index: [] });

export const rgb = (hex: string): [number, number, number] => new Color(hex).toArray() as [number, number, number];

/** One point, at `p` in the shape's plane and `z` off it, with its way out (in three directions for a cube). */
export function point(b: Build, p: P2, z: number, place: Place, colour: readonly number[], out: readonly number[] | null, pen?: P2): number {
  const [c, s] = [Math.cos(place.turn), Math.sin(place.turn)];
  b.position.push(place.x + (p[0] * c - p[1] * s) * place.scale, place.y + (p[0] * s + p[1] * c) * place.scale, place.z + z * (out && out.length === 3 ? place.scale : 1));
  b.colour.push(colour[0]!, colour[1]!, colour[2]!);
  if (out) b.hull.push(out[0]! * c - out[1]! * s, out[0]! * s + out[1]! * c, out[2] ?? 0);
  else b.hull.push(0, 0, 0);
  if (b.penAcross) {
    if (pen && !place.mark) b.penAcross.push(...pen);
    else b.penAcross.push(2, 2); // Outside the luminous stroke, including marks drawn over it.
  }
  b.copy.push(place.copy);
  b.frame.push(place.frame ?? -1);
  return b.position.length / 3 - 1;
}

export function geometryOf(b: Build): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(b.position), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(b.colour), 3));
  g.setAttribute("hull", new BufferAttribute(new Float32Array(b.hull), 3));
  g.setAttribute("copy", new BufferAttribute(new Float32Array(b.copy), 1));
  g.setAttribute("frame", new BufferAttribute(new Float32Array(b.frame), 1));
  if (b.penAcross) g.setAttribute("penAcross", new BufferAttribute(new Float32Array(b.penAcross), 2));
  g.setIndex(b.index);
  g.computeBoundingSphere();
  return g;
}
