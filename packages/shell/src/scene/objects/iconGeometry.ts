import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CatmullRomCurve3, SphereGeometry, TubeGeometry, Vector3 } from "three/webgpu";
import type { BufferGeometry } from "three/webgpu";
import { loadIconSvg } from "../../icons.ts";

const cache = new Map<string, Promise<BufferGeometry | null>>();

/**
 * Turns an outline icon into a soft solid: every stroke becomes a round tube with round ends.
 * The result is centred, `size` across, lying in the xy plane. One set, so the long tail matches.
 */
export function iconGeometry(name: string, size = 0.36): Promise<BufferGeometry | null> {
  const key = `${name}@${size}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = loadIconSvg(name).then((svg) => (svg ? extrude(svg, size) : null));
    cache.set(key, hit);
  }
  return hit;
}

function extrude(svg: string, size: number): BufferGeometry | null {
  const k = size / 24;
  const radius = 1.1 * k;
  const parts: BufferGeometry[] = [];
  const cap = new SphereGeometry(radius, 10, 8);
  for (const path of new SVGLoader().parse(svg).paths) {
    for (const sub of path.subPaths) {
      const points: Vector3[] = [];
      for (const p of sub.getPoints(10)) {
        const v = new Vector3((p.x - 12) * k, (12 - p.y) * k, 0);
        if (!points.length || points[points.length - 1]!.distanceTo(v) > 1e-5) points.push(v);
      }
      if (points.length < 2) continue;
      const closed = points[0]!.distanceTo(points[points.length - 1]!) < 1e-4;
      if (closed) points.pop();
      if (points.length < 2) continue;
      const curve = new CatmullRomCurve3(points, closed, "catmullrom", 0);
      parts.push(new TubeGeometry(curve, points.length * 3, radius, 8, closed));
      if (!closed) for (const end of [points[0]!, points[points.length - 1]!]) parts.push(cap.clone().translate(end.x, end.y, end.z));
    }
  }
  if (!parts.length) return null;
  const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  parts.forEach((g) => g.dispose());
  cap.dispose();
  return merged;
}
