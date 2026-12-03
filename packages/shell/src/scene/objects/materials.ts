import { attribute, cos, dot, float, length, mix, normalView, positionViewDirection, smoothstep, time, uniform, uv, vec3 } from "three/tsl";
import { Color, DoubleSide, MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from "three/webgpu";
import { shadowColour } from "../shadowColour.ts";
import { sackMaterial } from "./sackMaterial.ts";
import { tileMaterial } from "./tileMaterial.ts";

/** Soft, matte materials shared by every object in the room. Only these carry the accent colour. */
export type Materials = ReturnType<typeof makeMaterials>;

export function makeMaterials() {
  const accent = uniform(new Color("#f2b84b"));
  const look = { accent: "#f2b84b", dark: false };

  const soft = (color: string, roughness = 0.75) => {
    const m = new MeshStandardNodeMaterial({ roughness, metalness: 0 });
    m.color.set(color);
    return m;
  };

  // Shell: real pearl. A clear coat over a thin film, so its colour is in the reflection and moves as you move,
  // with the accent gathering toward its silhouette. Never grey: its shade is lit by the room.
  const shell = new MeshPhysicalNodeMaterial({ roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, iridescence: 1, iridescenceIOR: 1.38, sheen: 0.6, sheenRoughness: 0.4 });
  shell.iridescenceThicknessRange = [180, 520];
  shell.side = DoubleSide;
  const lift = uniform(0);
  const fresnel = float(1).sub(dot(normalView, positionViewDirection).clamp(0, 1));
  const film = cos(vec3(0, 2.1, 4.2).add(fresnel.mul(5.2)).add(time.mul(0.3))).mul(0.5).add(0.5);
  shell.colorNode = mix(vec3(0.985, 0.975, 1), mix(accent, film, 0.5), fresnel.pow(2.2).mul(0.55));
  shell.emissiveNode = mix(accent, film, 0.4).mul(lift.add(fresnel.pow(2).mul(0.12)));

  // Chief at a table: a small orb of light. Glass over a slow run of colour round the accent, lit from inside.
  const orb = new MeshPhysicalNodeMaterial({ roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 });
  const run = cos(vec3(0, 2.1, 4.2).add(normalView.y.mul(2.6)).add(normalView.x.mul(1.8)).add(time.mul(0.9))).mul(0.5).add(0.5);
  orb.colorNode = mix(mix(accent, run, 0.55), vec3(1, 1, 1), fresnel.pow(2.4).mul(0.65));
  orb.emissiveNode = mix(accent, run, 0.6).mul(0.5);

  const body = soft("#ffffff", 0.85);
  // A module's tile: gloss over the accent, lighter toward the top, like a lacquered object.
  const tint = new MeshPhysicalNodeMaterial({ roughness: 0.32, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.16 });
  tint.colorNode = mix(accent, vec3(1, 1, 1), fresnel.pow(3).mul(0.35));
  // Each module's tile is lacquered in its own colour. One material per colour, made on first use.
  const tiles = new Map<string, MeshPhysicalNodeMaterial>();
  const tile = (color: string) => {
    let m = tiles.get(color);
    if (!m) {
      m = new MeshPhysicalNodeMaterial({ roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12 });
      m.colorNode = mix(uniform(new Color(color)), vec3(1, 1, 1), fresnel.pow(3).mul(0.35));
      tiles.set(color, m);
    }
    return m;
  };
  // Soft things the hatchlings live among: felt in a colour of its own, one material per colour.
  const felts = new Map<string, MeshStandardNodeMaterial>();
  const felt = (color: string) => {
    let m = felts.get(color);
    if (!m) felts.set(color, (m = soft(color, 0.92)));
    return m;
  };
  // A bean bag's cloth: brushed, in a colour of its own, its seams and the patch on top a shade deeper.
  const sacks = new Map<string, MeshPhysicalNodeMaterial>();
  const sack = (color: string) => {
    let m = sacks.get(color);
    if (!m) sacks.set(color, (m = sackMaterial(color)));
    return m;
  };
  // The pen's floor: carpet tiles in tints of the accent, washed pale by day and sunk into ink by night.
  const paper = uniform(new Color("#ffffff"));
  const carpet = tileMaterial(accent, paper);
  // The easel's legs: the accent, washed the same way, deeper.
  const matEdge = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  matEdge.colorNode = mix(accent, paper, 0.42);
  const ink = soft("#2b2b30", 0.5);
  const glyph = soft("#ffffff", 0.5);

  // A hatchling: velvety felt in its own colours, not plastic. No clear coat and a weak, broad specular, so the
  // light sits in the form rather than on it. The sheen is the coat's own colour, lifted, where the light grazes.
  const clay = new MeshPhysicalNodeMaterial({ roughness: 0.82, metalness: 0, specularIntensity: 0.35, sheen: 1, sheenRoughness: 0.6 });
  const coat = attribute("color", "vec3");
  clay.colorNode = mix(coat, vec3(1, 1, 1), fresnel.pow(3).mul(0.12));
  clay.sheenNode = mix(coat, vec3(1, 1, 1), 0.45);
  // Eyes are wet: deep, glossy, with a bright glint.
  const eye = new MeshPhysicalNodeMaterial({ roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 });
  eye.color.set("#2a1b3d");
  const glint = new MeshBasicNodeMaterial();
  glint.color.set("#ffffff");
  const mouth = soft("#f0507a", 0.5);

  // Contact shadow: a soft dark pool where an object meets the floor.
  const contact = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const pool = uniform(new Color("#000000"));
  contact.colorNode = pool;
  const fall = smoothstep(float(0.05), float(0.5), length(uv().sub(0.5))).oneMinus();
  const strength = uniform(0.2);
  contact.opacityNode = fall.mul(fall).mul(strength);

  return {
    shell,
    orb,
    body,
    tint,
    tile,
    felt,
    sack,
    carpet: carpet.material,
    layCarpet: carpet.lay,
    matEdge,
    ink,
    glyph,
    clay,
    eye,
    glint,
    mouth,
    contact,
    setAccent: (color: string) => {
      accent.value.set(color);
      look.accent = color;
      if (!look.dark) shadowColour(color, pool.value);
    },
    setDark: (dark: boolean) => {
      look.dark = dark;
      strength.value = dark ? 0.45 : 0.32;
      lift.value = dark ? 0.03 : 0;
      paper.value.set(dark ? "#17142e" : "#ffffff");
      carpet.setDark(dark);
      // In the white room a contact shadow is colour too.
      if (dark) pool.value.set("#000000"); else shadowColour(look.accent, pool.value);
    },
    dispose: () => [shell, orb, body, tint, ink, glyph, clay, eye, glint, mouth, contact, carpet.material, matEdge, ...tiles.values(), ...felts.values(), ...sacks.values()].forEach((m) => m.dispose()),
  };
}
