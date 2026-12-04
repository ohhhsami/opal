// The pen's floor: square carpet tiles laid a quarter turn apart, as an office lays them. Every other tile has its
// pile the other way, so it takes the light a shade differently; the seams are tight. Drawn from the tile count
// alone, with every edge filtered to the pixel, so the seams stay crisp and nothing shimmers at the room's distance.
// Tints of the egg's own colour by day and by night, never grey. It is not lit: the room's own shadow floor lies
// over it, so shadows on the tiles are the same colour as on the white floor beside them.
import { abs, clamp, dot, float, floor, fract, fwidth, max, mix, mod, sin, smoothstep, uniform, uv, vec2 } from "three/tsl";
import { Color, MeshBasicNodeMaterial, Vector2 } from "three/webgpu";

const colour = () => uniform(new Color());
type ColourUniform = ReturnType<typeof colour>;

/** How wide a seam is, as a part of a tile, and how many ribs of pile cross one. */
const SEAM = 0.014;
const RIBS = 11;

export function tileMaterial(accent: ColourUniform, paper: ColourUniform) {
  /** How many tiles the floor is across and deep. The mesh's uv runs 0 to 1 over the whole floor. */
  const count = uniform(new Vector2(8, 7));
  /** How much of the accent each part takes: the two ways the pile lies, the ribs, the seam, the far corners. */
  const tint = { a: uniform(0.14), b: uniform(0.215), rib: uniform(0.045), seam: uniform(0.4), far: uniform(0.07) };

  const p = uv().mul(count);
  const cell = floor(p);
  const dp = max(fwidth(p), 1e-5);
  // Which way this tile's pile lies: every other one, like a chessboard.
  const turned = mod(cell.x.add(cell.y), 2);
  // No two tiles are dyed quite alike.
  const dye = fract(sin(dot(cell, vec2(127.1, 311.7))).mul(43758.5453)).sub(0.5);
  // The pile shows as fine ribs across the way it lies. Too fine to draw, they fade to their mean rather than flicker.
  const along = mix(p.y, p.x, turned).mul(RIBS);
  const fine = mix(dp.y, dp.x, turned).mul(RIBS);
  const ribs = sin(along.mul(Math.PI * 2)).mul(0.5).mul(smoothstep(0.33, 0.1, fine));

  // Seams: a line where tiles meet, never thinner than a pixel, fading instead when it would be.
  const width = clamp(vec2(SEAM, SEAM), dp, vec2(0.5, 0.5));
  const soft = dp.mul(1.5);
  const near = abs(fract(p).mul(2).sub(1)).oneMinus();
  const lines = smoothstep(width.add(soft), width.sub(soft), near).mul(vec2(SEAM, SEAM).div(width).clamp(0, 1));
  const seam = mix(lines.x, float(1), lines.y);

  // A wash of light across the whole floor: clearer in the middle, a little deeper toward its far corners.
  const from = uv().sub(vec2(0.5, 0.42));
  const depth = dot(from, from).mul(2.2).clamp(0, 1);

  const amount = mix(tint.a, tint.b, turned).add(dye.mul(0.025)).add(ribs.mul(tint.rib)).add(depth.mul(tint.far));
  const material = new MeshBasicNodeMaterial();
  material.colorNode = mix(paper, accent, mix(amount, tint.seam, seam).clamp(0, 1));
  // Laid down first, and under the room's shadows: it never hides what stands on it.
  material.depthWrite = false;

  return {
    material,
    /** The floor is `across` tiles by `deep`. */
    lay: (across: number, deep: number) => count.value.set(across, deep),
    /** By night the tiles sink into the room's ink, a little clearer than it, and the seams are the dark part. */
    setDark: (dark: boolean) => {
      tint.a.value = dark ? 0.045 : 0.14;
      tint.b.value = dark ? 0.065 : 0.215;
      tint.rib.value = dark ? 0.014 : 0.045;
      tint.seam.value = dark ? 0.018 : 0.4;
      tint.far.value = dark ? -0.018 : 0.07;
    },
  };
}
