import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ExtrudeGeometry } from "three/webgpu";
import type { BufferGeometry } from "three/webgpu";
import { iconSvg, loadIcon } from "../../icons.ts";
import type { IconArt } from "../../icons.ts";

const cache = new Map<string, Promise<BufferGeometry | null>>();

/** How far the solid stands out of its tile, how far it is sunk into it, and the round of its edge. */
const RISE = 0.016;
const SINK = 0.004;
const BEVEL = 0.005;

/**
 * Turns a filled icon into a soft solid: its shapes are extruded and their edges rounded.
 * The result is centred, `size` across, facing +z with its back just behind z = 0. One set, so the long tail matches.
 */
export function iconGeometry(name: string, size = 0.36): Promise<BufferGeometry | null> {
  const key = `${name}@${size}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = loadIcon(name).then((art) => (art ? extrude(art, size) : null));
    cache.set(key, hit);
  }
  return hit;
}

function extrude(art: IconArt, size: number): BufferGeometry | null {
  const { grid } = art;
  const k = size / grid;
  const bevel = BEVEL / k;
  const depth = (RISE + SINK) / k - bevel * 2;
  const parts: BufferGeometry[] = [];
  for (const path of new SVGLoader().parse(iconSvg(art)).paths) {
    for (const shape of path.toShapes()) {
      // The bevel is cut inward, so the outline stays the size it was drawn.
      parts.push(new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 10 }));
    }
  }
  if (!parts.length) return null;
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  if (!merged) return null;
  // SVG runs y down. A half turn about x sets it upright without mirroring it. The solid then ends at z = RISE.
  merged.translate(-grid / 2, -grid / 2, bevel).rotateX(Math.PI).scale(k, k, k).translate(0, 0, RISE);
  return merged;
}
