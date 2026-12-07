// The giant's skin (plan/48-onboarding.md): night sky, not flesh. A dark body the colour of deep space with
// slow clouds of Opal's colours in it, a pale light along every edge that turns away, and Opal's own light on
// what is near it: the palm, the fingers, the chest, the underside of the chin. The stars inside are giant.ts.
// The skin is made from the figure's shape (figure.ts, surface.ts) a little each frame, and spreads out from
// the hand as the view comes round.
import { dot, length, mix, mx_fractal_noise_float, mx_noise_float, normalLocal, normalView, normalize, positionLocal, positionViewDirection, pow, smoothstep, uniform, vec3 } from "three/tsl";
import { BufferAttribute, BufferGeometry, Color, Mesh, MeshBasicNodeMaterial } from "three/webgpu";
import { SKINS, toScene } from "./figure.ts";
import { skinOf } from "./surface.ts";
import type { Skin } from "./surface.ts";

export type BodyColours = { own: string; violet: string; blue: string; pink: string; rim: string };

/** Where the skin spreads from: the palm, in the scene's measure. */
export const PALM = [-0.9, -2.4, 0] as const;
/** How far the spreading front has gone when `show` is 1: past the farthest of the giant. */
export const REACH = 27;

type V = readonly [number, number, number];
/** A skin with the triangles that lie wholly inside a box left out. */
function without(skin: Skin, lo: V, hi: V): Skin {
  const p = skin.position;
  const inside = (i: number): boolean => p[i * 3]! > lo[0] && p[i * 3]! < hi[0] && p[i * 3 + 1]! > lo[1] && p[i * 3 + 1]! < hi[1] && p[i * 3 + 2]! > lo[2] && p[i * 3 + 2]! < hi[2];
  const kept: number[] = [];
  for (let i = 0; i < skin.index.length; i += 3) {
    const a = skin.index[i]!, b = skin.index[i + 1]!, c = skin.index[i + 2]!;
    if (!(inside(a) && inside(b) && inside(c))) kept.push(a, b, c);
  }
  return { position: p, normal: skin.normal, index: new Uint32Array(kept) };
}

export function buildBody(colours: BodyColours) {
  const u = {
    /** 0 unseen, 1 all there. */
    show: uniform(0),
    t: uniform(0),
    /** How strongly Opal lights it. */
    glow: uniform(1),
    own: uniform(new Color(colours.own)),
    violet: uniform(new Color(colours.violet)),
    blue: uniform(new Color(colours.blue)),
    pink: uniform(new Color(colours.pink)),
    rim: uniform(new Color(colours.rim)),
  };
  const p = positionLocal;
  const n = normalize(normalView);
  const v = normalize(positionViewDirection);
  const facing = dot(n, v).clamp(0, 1);

  // Deep space: indigo, never black and never grey, with slow clouds.
  const cloud = mx_fractal_noise_float(p.mul(0.11).add(vec3(0, u.t.mul(0.012), 0)), 3, 2, 0.5).mul(0.5).add(0.5);
  const wisp = mx_noise_float(p.mul(0.27).add(vec3(u.t.mul(0.02), 3.1, 0))).mul(0.5).add(0.5);
  // Its night leans to Opal's colour of the moment, with navy kept under it so a pale colour still reads as night.
  const night = mix(mix(vec3(0.012, 0.018, 0.085), u.own.mul(0.035), 0.65), mix(vec3(0.022, 0.04, 0.17), u.own.mul(0.13), 0.65), cloud);
  const clouds = mix(u.violet, u.pink, wisp).mul(smoothstep(0.5, 0.9, cloud)).mul(0.1).add(u.blue.mul(smoothstep(0.55, 0.95, wisp)).mul(0.05));

  // The pale edge, and a wider soft one under it.
  const edge = pow(facing.oneMinus(), 4);
  const soft = pow(facing.oneMinus(), 1.6);
  const rim = u.rim.mul(edge.mul(1.6)).add(mix(u.own, u.violet, 0.5).mul(soft).mul(0.07));

  // Opal's light, from the middle of the scene.
  const far = length(p);
  const toward = dot(normalize(normalLocal), p.div(far).negate());
  const lit = smoothstep(-0.1, 1, toward).div(far.mul(far).div(9).add(1));
  const light = mix(mix(u.pink, u.violet, wisp), vec3(1, 1, 1), 0.12).mul(lit).mul(u.glow).mul(0.42);

  // It comes into being from the hand outward.
  const front = u.show.mul(REACH).sub(length(p.sub(vec3(...PALM)))).sub(mx_noise_float(p.mul(0.4)).mul(1.6));
  const there = smoothstep(0, 2.6, front);
  const lead = there.mul(there.oneMinus()).mul(4);

  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: true });
  material.colorNode = night.add(clouds).add(rim).add(light).add(u.rim.mul(lead).mul(0.5));
  material.opacityNode = there;
  material.fog = false;

  const geometry = new BufferGeometry();
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1.5;
  mesh.visible = false;

  const pieces: Skin[] = [];
  let making: Generator<undefined, Skin, undefined> | null = null;
  let ready = false;
  /** Makes more of the skin for a few milliseconds. True once it is all there. */
  const prepare = (ms: number): boolean => {
    if (ready) return true;
    const until = performance.now() + ms;
    while (pieces.length < SKINS.length) {
      const piece = SKINS[pieces.length]!;
      making ??= skinOf(piece.field, piece.lo, piece.cells, piece.cell);
      const step = making.next();
      if (step.done) { pieces.push(piece.not ? without(step.value, piece.not.lo, piece.not.hi) : step.value); making = null; }
      if (performance.now() > until) return false;
    }
    let corners = 0, indices = 0;
    for (const s of pieces) { corners += s.position.length; indices += s.index.length; }
    const position = new Float32Array(corners), normal = new Float32Array(corners), index = new Uint32Array(indices);
    let at = 0, ia = 0;
    for (const s of pieces) {
      for (let i = 0; i < s.position.length; i += 3) {
        const q = toScene(s.position[i]!, s.position[i + 1]!, s.position[i + 2]!);
        position[at + i] = q[0]; position[at + i + 1] = q[1]; position[at + i + 2] = q[2];
      }
      normal.set(s.normal, at);
      for (let i = 0; i < s.index.length; i++) index[ia + i] = s.index[i]! + at / 3;
      at += s.position.length; ia += s.index.length;
    }
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    geometry.setAttribute("normal", new BufferAttribute(normal, 3));
    geometry.setIndex(new BufferAttribute(index, 1));
    pieces.length = 0;
    ready = true;
    return true;
  };
  return { u, mesh, material, geometry, prepare, ready: () => ready };
}
