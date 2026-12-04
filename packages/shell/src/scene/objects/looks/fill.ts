// The fill of the outline look (plan/38-figure-look.md): the room's materials with the light taken out. A colour
// is what it is from every side, with at most one drawn tone on the side turned from the world's key light, in the
// world's own shadow colour: which is what lets a flat figure stand in the same air as a felt one.
import { roomPaint, worldFromClip } from "../../lamp-light.ts";
import { penInk, pigment } from "./night.ts";
import { attribute, Fn, fwidth, mix, normalWorld, positionLocal, smoothstep, uniform, vec3 } from "three/tsl";
import { Color, MeshBasicNodeMaterial, Vector3 } from "three/webgpu";
import type { Material } from "three/webgpu";
import type { Node } from "three/webgpu";
import type { CreatureLook } from "@egg/schema";
import type { Materials } from "../materials.ts";
import { inPicture, placed } from "./motion.ts";

/** The room's own ink, for eyes. */
const INK = "#2a1b3d";
/** Where the world's key light stands (plan/35-world.md): above and in front, a little to the left. */
const KEY = new Vector3(-3.5, 12, 6.5).normalize();
/** What the side turned from it is laid over with: the lilac the world's own shadows are on white. */
const TONE = new Color("#cbb9ff");
/** How far a surface must turn from the light before the tone is drawn on it: the tone is a crescent, not a half. */
const EDGE = 0.02;

/** Whether a part made of this material carries the line. Eyes, glints and mouths are marks, and do not. */
export const isLined = (material: Material | Material[]): boolean => !Array.isArray(material) && material.userData.lined === true;

/**
 * A colour as the world's light leaves it: itself, and on the side turned from the key light one tone of it, with
 * a hard edge, as a drawn shadow has. The tone is the colour under lilac, never a grey. `shade` 0 is perfectly flat.
 */
export function lit(colour: Node<"vec3">, shade: number): Node<"vec3"> {
  if (shade <= 0) return colour;
  const facing = normalWorld.dot(vec3(KEY.x, KEY.y, KEY.z)).toVar();
  const soft = fwidth(facing).mul(0.75).max(1e-4);
  const turned = smoothstep(soft.negate().add(EDGE), soft.add(EDGE), facing).oneMinus();
  return mix(colour, colour.mul(vec3(...TONE.toArray())), turned.mul(shade));
}

function flat(colour: Node<"vec3">, shade: number, lined: boolean, name: string): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.name = name;
  m.colorNode = roomPaint(lit(lined ? pigment(colour, 0.045) : colour, shade));
  m.userData.lined = lined;
  m.userData.shared = true;
  return m;
}

/**
 * A sculpture's own colours. Where it has been told which two colours each point lies between (`sharp.ts`), the
 * edge between them is drawn hard, one pixel soft at any size; otherwise its colours as they are, or white.
 */
const coat = Fn((builder) => {
  const geometry = (builder as unknown as { geometry: { hasAttribute(name: string): boolean } }).geometry;
  if (geometry.hasAttribute("inkA")) {
    const t = attribute("inkT", "float").toVar();
    const soft = fwidth(t).mul(0.75).max(1e-4);
    return mix(attribute("inkA", "vec3"), attribute("inkB", "vec3"), smoothstep(soft.negate().add(0.5), soft.add(0.5), t));
  }
  return geometry.hasAttribute("color") ? attribute("color", "vec3") : vec3(1, 1, 1);
});

const cards = new Map<boolean, MeshBasicNodeMaterial>();

/** Cards share their fill. Only drawn strokes sample a pen cross section. */
export function cardMaterial(strokes = false): MeshBasicNodeMaterial {
  const card = cards.get(strokes);
  if (card) return card;
  const m = new MeshBasicNodeMaterial();
  m.name = "flat-card";
  m.positionNode = placed(positionLocal);
  const clip = inPicture(positionLocal);
  m.vertexNode = clip;
  const colour = pigment(attribute("color", "vec3"), 0.032);
  m.colorNode = roomPaint(strokes ? penInk(colour) : colour, worldFromClip(clip));
  m.userData.shared = true;
  cards.set(strokes, m);
  return m;
}

/** Marks a material whose parts the look does not draw at all. */
const unseen = (m: MeshBasicNodeMaterial): MeshBasicNodeMaterial => {
  m.userData.unseen = true;
  return m;
};
export const isUnseen = (material: Material | Material[]): boolean => !Array.isArray(material) && material.userData.unseen === true;

const hue = (hex: string): Node<"vec3"> => uniform(new Color(hex)) as unknown as Node<"vec3">;

/** The room's materials, each as a flat colour. Whatever is not a creature's is left as the room has it. */
export function flatMaterials(base: Materials, look: CreatureLook): Materials {
  const shade = look.fill.shade;
  const colours = new Map<string, MeshBasicNodeMaterial>();
  const coloured = (kind: string) => (colour: string) => {
    const key = `${kind}/${colour}`;
    let m = colours.get(key);
    if (!m) colours.set(key, (m = flat(hue(colour), shade, true, key)));
    return m;
  };
  const made = {
    clay: flat(coat() as unknown as Node<"vec3">, shade, true, "flat-coat"),
    shell: flat(hue("#ffffff"), shade, true, "flat-white"),
    // What the room does in the egg's colour, a figure does in its line's: its collar is its own, and so needs no line.
    tint: flat(hue(look.line.color), 0, false, "flat-tint"),
    eye: flat(hue(INK), 0, false, "flat-eye"),
    // A drawn eye is ink and nothing else: the wet glint is felt's, and is left undrawn.
    glint: unseen(flat(hue(INK), 0, false, "flat-glint")),
    mouth: flat(hue("#f0507a"), 0, false, "flat-mouth"),
    tile: coloured("tile"),
    felt: coloured("felt"),
  };
  const own = [made.clay, made.shell, made.tint, made.eye, made.glint, made.mouth];
  return {
    ...base,
    ...(made as unknown as Pick<Materials, keyof typeof made>),
    dispose: () => [...own, ...colours.values()].forEach((m) => m.dispose()),
  };
}
