// What the world is made of: Egg's own materials (pearl, lacquer, felt, the creatures' clay), one set for the whole
// page, and the few more a city needs: pearl in a colour of its own, an unlit wash, and paler tints of the palette.
// Everything here is shared, and marked so, so letting go of one object never frees what the rest still wear.
import { cos, dot, float, mix, normalView, positionViewDirection, positionWorld, sin, smoothstep, time, uniform, vec3 } from "three/tsl";
import { Color, MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, ShadowNodeMaterial } from "three/webgpu";
import type { BufferGeometry, Material } from "three/webgpu";
import { GEO, makeMaterials, shadowColour, shifted } from "./egg.ts";

/** The colour of the world's own light: the violet the room's shadows are, which every shadow here runs through. */
export const LIGHT = "#8a7dff";

const made = makeMaterials();
made.setAccent(LIGHT);
/** 0 by day, 1 by night: what every material here that changes with the hour reads. */
export const night = uniform(0);

/** Marks a material or a shape as everyone's: `ctx.drop` leaves it alone. */
export const shared = <T extends Material | BufferGeometry>(it: T): T => {
  it.userData.shared = true;
  return it;
};
for (const m of [made.shell, made.body, made.tint, made.ink, made.glyph, made.clay, made.eye, made.glint, made.mouth, made.contact, made.carpet, made.matEdge]) shared(m);
for (const g of Object.values(GEO)) shared(g);

// Plaza mats, arches and hills share the same dye, mixed into pale felt by day and ink by night. The two colours
// are given to the shader, not written into it, so every one of these is the same program whatever its colour.
const fieldFelts = new Map<string, MeshStandardNodeMaterial>();
function fieldFelt(colour: string, amount: number): MeshStandardNodeMaterial {
  const key = `${colour}/${amount}`;
  const kept = fieldFelts.get(key);
  if (kept) return kept;
  const dye = new Color(colour);
  const day = dye.clone().lerp(new Color("#ffffff"), amount);
  const dark = dye.clone().multiplyScalar(0.25).lerp(new Color("#353454"), amount);
  const material = shared(new MeshStandardNodeMaterial({ roughness: 0.92 }));
  material.colorNode = mix(uniform(day), uniform(dark), night);
  fieldFelts.set(key, material);
  return material;
}

const fresnel = float(1).sub(dot(normalView, positionViewDirection).clamp(0, 1));
const pearls = new Map<string, MeshPhysicalNodeMaterial>();
/**
 * Pearl with a colour of its own in its reflection: white where the light lands, the colour gathering at its edge.
 * `own` gives one that is nobody else's, so it can be thinned by itself; whoever asked for it lets go of it.
 */
function pearl(colour: string, own = false): MeshPhysicalNodeMaterial {
  const kept = own ? undefined : pearls.get(colour);
  if (kept) return kept;
  const m = new MeshPhysicalNodeMaterial({ roughness: 0.24, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1, iridescence: 1, iridescenceIOR: 1.38, sheen: 0.6, sheenRoughness: 0.4, transparent: own });
  m.iridescenceThicknessMinimum = 180;
  m.iridescenceThicknessMaximum = 520;
  const tint = uniform(new Color(colour));
  const film = cos(vec3(0, 2.1, 4.2).add(fresnel.mul(5.2)).add(time.mul(0.3))).mul(0.5).add(0.5);
  m.colorNode = mix(mix(vec3(0.985, 0.975, 1), vec3(0.085, 0.11, 0.20), night), mix(tint, film, 0.45), fresnel.pow(2.2).mul(0.6));
  m.emissiveNode = mix(tint, film, 0.4).mul(fresnel.pow(2).mul(0.1));
  if (!own) pearls.set(colour, shared(m));
  return m;
}

const washes = new Map<string, MeshBasicNodeMaterial>();
/** Flat colour that no light changes, see-through by `opacity`: for ribbons of light and marks on the ground. */
function wash(colour: string, opacity = 1): MeshBasicNodeMaterial {
  const key = `${colour}/${opacity}`;
  let m = washes.get(key);
  if (m) return m;
  m = new MeshBasicNodeMaterial({ transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
  m.color.set(colour);
  washes.set(key, shared(m));
  return m;
}

let cloudOf: MeshStandardNodeMaterial | null = null;
/** What a cloud is made of: white felt with a light of its own, so its underside, which no lamp reaches, is pale and not grey. */
function cloud(): MeshStandardNodeMaterial {
  if (cloudOf) return cloudOf;
  const m = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  m.colorNode = mix(vec3(1), vec3(0.10, 0.13, 0.26), night);
  m.emissiveNode = mix(vec3(...new Color("#fff0f8").toArray()), vec3(0.009, 0.012, 0.028), night);
  m.emissiveIntensity = 0.46;
  return (cloudOf = shared(m));
}

let shadeOf: ShadowNodeMaterial | null = null;
/**
 * What catches shadows: it draws only where a shadow falls, and the shadow is colour. Like light through glass it
 * runs from a warm hue to a cool one across the ground. The floor wears it, and so does a sheet laid over every mat,
 * so a shadow is the same colours wherever it lands and never the grey a lit surface would make of it.
 */
function shade(): ShadowNodeMaterial {
  if (shadeOf) return shadeOf;
  const m = new ShadowNodeMaterial({ transparent: true, opacity: 0.46, fog: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const warm = uniform(shifted(LIGHT, 0.2, new Color()));
  const mid = uniform(shadowColour(LIGHT));
  const cool = uniform(shifted(LIGHT, -0.14, new Color()));
  const drift = positionWorld.x.mul(0.026).add(positionWorld.z.mul(0.016));
  const a = smoothstep(-1, 1, sin(drift));
  const b = smoothstep(-1, 1, sin(drift.mul(0.61).add(2.1)));
  m.colorNode = mix(mix(mid, warm, a.mul(0.75)), cool, b.mul(0.6)).mul(mix(1, 0.003, night));
  return (shadeOf = shared(m));
}

/** The world's materials. `tile` is lacquer, `felt` is felt and `sack` is a bean bag's cloth, each in any colour, one material a colour. */
export const mats = {
  ...made,
  setDark(dark: boolean) { made.setDark(dark); night.value = dark ? 1 : 0; },
  tile: (colour: string) => shared(made.tile(colour)),
  felt: (colour: string) => shared(made.felt(colour)),
  sack: (colour: string) => shared(made.sack(colour)),
  fieldFelt,
  pearl,
  wash,
  shade,
  cloud,
};
