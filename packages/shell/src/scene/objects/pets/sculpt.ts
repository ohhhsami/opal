import { BufferAttribute, BufferGeometry } from "three/webgpu";
import type { Species } from "../../../types.ts";
import { BIRDS } from "./birds.ts";
import { CELL } from "./cell.ts";
import type { Box, Form, Limb } from "./form.ts";
import { surface } from "./mesher.ts";
import { PETS } from "./pets.ts";
import { ball, colourer, field, paint, part } from "./sdf.ts";
import type { Paint, Part, Shape, V3 } from "./sdf.ts";

export const FORMS: Record<Species, () => Form> = { ...BIRDS, ...PETS };

export type Sculpt = { form: Form; dist: Shape; body: BufferGeometry; tail: BufferGeometry | null; head: BufferGeometry | null; arm: BufferGeometry | null; foot: BufferGeometry | null };

/** Meshes the solids and paints the result. */
export function solid(parts: Part[], paints: Paint[], min: V3, max: V3, cell: number): BufferGeometry {
  const s = surface(field(parts), min, max, cell);
  const colour = colourer(parts, paints);
  const colours = new Float32Array(s.positions.length);
  for (let i = 0; i < s.positions.length; i += 3) colour(s.positions[i]!, s.positions[i + 1]!, s.positions[i + 2]!, colours, i);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(s.positions, 3));
  g.setAttribute("normal", new BufferAttribute(s.normals, 3));
  g.setAttribute("color", new BufferAttribute(colours, 3));
  g.setIndex(new BufferAttribute(s.indices, 1));
  g.computeBoundingSphere();
  return g;
}

/** A right limb, with the body's paint where it crosses it, set about its own pivot so it can turn there. */
function limbOf(l: Limb, paints: Paint[], box?: Box): BufferGeometry | null {
  if (!l.parts.length) return null;
  const [x, y, z] = l.pivot;
  const [min, max] = box ?? [[x - 0.32, y - 0.5, z - 0.4], [x + 0.36, y + 0.3, z + 0.44]];
  return solid(l.parts, paints, min, max, CELL).translate(-x, -y, -z);
}

/** A form's sculpture, made now and kept by nobody: `sculpt` and the packs keep theirs. */
export function sculptForm(form: Form): Sculpt {
  const b = form.boxes;
  const whole = b?.body ?? [[-0.62, -0.06, -0.72], [0.62, 1.44, 0.58]];
  return {
    form,
    dist: field([...form.parts, ...(form.head?.parts ?? [])]),
    body: solid(form.parts, form.paints, whole[0], whole[1], CELL),
    tail: form.tail ? solid(form.tail.parts, form.tail.paints, ...(b?.tail ?? ([[-0.3, -0.2, -0.45], [0.5, 0.62, 0.3]] as const)), CELL) : null,
    head: form.head ? solid(form.head.parts, form.paints, ...(b?.head ?? ([[-0.62, 0.2, -0.72], [0.62, 1.44, 0.58]] as const)), CELL) : null,
    arm: limbOf(form.arms, form.paints, b?.arm),
    foot: limbOf(form.feet, form.paints, b?.foot),
  };
}

const SHAPES = ["body", "tail", "head", "arm", "foot"] as const;
type Arrays = { position: Float32Array; normal: Float32Array; color: Float32Array; index: Uint32Array };
/** A sculpture's shapes as plain numbers: what one thread makes and another draws. */
export type SentSculpt = Record<(typeof SHAPES)[number], Arrays | null>;

/** A sculpture as it is sent to another thread, and the memory that goes with it. */
export function sendSculpt(s: Sculpt): { sent: SentSculpt; buffers: ArrayBuffer[] } {
  const buffers: ArrayBuffer[] = [];
  const sent = Object.fromEntries(SHAPES.map((name) => {
    const g = s[name];
    if (!g) return [name, null];
    const arrays = { position: g.getAttribute("position").array, normal: g.getAttribute("normal").array, color: g.getAttribute("color").array, index: g.index!.array } as Arrays;
    for (const a of Object.values(arrays)) buffers.push(a.buffer as ArrayBuffer);
    return [name, arrays];
  })) as SentSculpt;
  return { sent, buffers };
}

/** The sculpture of a form whose shapes were made on another thread. */
export function sculptFrom(form: Form, sent: SentSculpt): Sculpt {
  const shape = (a: Arrays | null): BufferGeometry | null => {
    if (!a) return null;
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(a.position, 3));
    g.setAttribute("normal", new BufferAttribute(a.normal, 3));
    g.setAttribute("color", new BufferAttribute(a.color, 3));
    g.setIndex(new BufferAttribute(a.index, 1));
    g.computeBoundingSphere();
    return g;
  };
  return { form, dist: field([...form.parts, ...(form.head?.parts ?? [])]), body: shape(sent.body)!, tail: shape(sent.tail), head: shape(sent.head), arm: shape(sent.arm), foot: shape(sent.foot) };
}

/** Gives a sculpture's meshes back. Anything still drawing them sculpts nothing: they are sent again when next drawn. */
export function dropSculpt(s: Sculpt): void {
  for (const g of [s.body, s.tail, s.head, s.arm, s.foot]) g?.dispose();
}

const sculpts = new Map<Species, Sculpt>();

/** A species' sculpture. Made the first time it is needed, then shared by every hatchling of that species. */
export function sculpt(species: Species): Sculpt {
  const known = sculpts.get(species);
  if (known) return known;
  const made = sculptForm(FORMS[species]());
  sculpts.set(species, made);
  return made;
}

const wings = new Map<string, BufferGeometry>();

/** A right wing, flat, reaching out along +x from its root. Coloured for a bird, plain for pearl. */
export function wing(color = "#ffffff", tip = color): BufferGeometry {
  const key = `${color}/${tip}`;
  const known = wings.get(key);
  if (known) return known;
  // A full, rounded wing rising up and out, its edge scalloped by four overlapping feathers.
  const parts = [
    part(ball([0.19, 0.1, 0], [0.25, 0.135, 0.11], [0, 0, 0.5]), color),
    part(ball([0.37, 0.29, 0], [0.17, 0.068, 0.09], [0, 0, 0.8]), color, 0.022),
    part(ball([0.38, 0.14, 0], [0.17, 0.068, 0.09], [0, 0, 0.4]), color, 0.022),
    part(ball([0.32, 0.01, 0], [0.15, 0.064, 0.09], [0, 0, 0.05]), color, 0.022),
    part(ball([0.21, -0.07, 0], [0.12, 0.058, 0.09], [0, 0, -0.3]), color, 0.022),
  ];
  const g = solid(parts, [paint(ball([0.5, 0.2, 0], [0.22, 0.45, 0.3]), tip, 0.1)], [-0.14, -0.26, -0.16], [0.64, 0.56, 0.16], 0.014);
  g.scale(1, 1, 0.42);
  g.computeVertexNormals();
  wings.set(key, g);
  return g;
}
