// Hard edges for a sculpture's colours (plan/38-figure-look.md). A sculpted creature's paint melts from one
// colour into the next, which felt wants and a flat figure does not. Here each point is told which two of the
// creature's colours it lies between and how far along; the edge between them is then drawn where it is halfway,
// as sharp as the picture can hold at any size. Plain numbers: it runs without a GPU.
import { BufferAttribute, BufferGeometry } from "three/webgpu";

/** Two points this close in colour are the same colour. Compared as the eye does, not as light adds up. */
const SAME = 0.045;
/** A point whose neighbours all differ from it by less than this lies in one colour, not between two. */
const LEVEL = 0.012;
const MOST = 14;

const sharps = new WeakMap<BufferGeometry, BufferGeometry>();

/**
 * The same shape, with `inkA`, `inkB` and `inkT` beside its colours: the two colours a point lies between and how
 * far from the first to the second. A shape with one colour, or none, or no faces to walk, comes back as it is.
 */
export function sharpened(geometry: BufferGeometry): BufferGeometry {
  const known = sharps.get(geometry);
  if (known) return known;
  const made = inked(geometry) ?? geometry;
  // One copy serves every figure of the sculpture: nobody letting go of a figure may free it.
  if (made !== geometry) made.userData.shared = true;
  sharps.set(geometry, made);
  return made;
}

function inked(geometry: BufferGeometry): BufferGeometry | null {
  const colour = geometry.getAttribute("color") as BufferAttribute | undefined;
  const index = geometry.index;
  if (!colour || !index || geometry.hasAttribute("inkA")) return null;
  const n = colour.count;
  const lin = colour.array as Float32Array;
  // As the eye compares them.
  const seen = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) seen[i] = Math.sqrt(Math.max(0, lin[i]!));
  const far = (a: number, b: number) => Math.hypot(seen[a * 3]! - seen[b * 3]!, seen[a * 3 + 1]! - seen[b * 3 + 1]!, seen[a * 3 + 2]! - seen[b * 3 + 2]!);

  const spread = new Float32Array(n);
  const faces = index.array;
  for (let f = 0; f < faces.length; f += 3) {
    for (let e = 0; e < 3; e++) {
      const [a, b] = [faces[f + e]!, faces[f + ((e + 1) % 3)]!];
      const d = far(a, b);
      if (d > spread[a]!) spread[a] = d;
      if (d > spread[b]!) spread[b] = d;
    }
  }

  // The creature's colours: what the points that lie in one colour agree on.
  const inks: { at: [number, number, number]; lin: [number, number, number]; count: number }[] = [];
  const own = new Int16Array(n).fill(-1);
  for (let v = 0; v < n; v++) {
    if (spread[v]! > LEVEL) continue;
    const c: [number, number, number] = [seen[v * 3]!, seen[v * 3 + 1]!, seen[v * 3 + 2]!];
    let k = inks.findIndex((ink) => Math.hypot(ink.at[0] - c[0], ink.at[1] - c[1], ink.at[2] - c[2]) < SAME);
    if (k < 0) {
      if (inks.length >= MOST * 3) continue;
      k = inks.push({ at: c, lin: [lin[v * 3]!, lin[v * 3 + 1]!, lin[v * 3 + 2]!], count: 0 }) - 1;
    }
    inks[k]!.count += 1;
    own[v] = k;
  }
  // A colour only two or three points hold is a speck of blend, not a colour. Too many colours is a gradient: leave it.
  const kept = inks.map((ink, k) => ({ ink, k })).filter(({ ink }) => ink.count >= 3);
  if (kept.length < 2 || kept.length > MOST) return null;
  const order = new Int16Array(inks.length).fill(-1);
  kept.forEach(({ k }, i) => (order[k] = i));
  const P = kept.map(({ ink }) => ink);

  // Every point: the colour it lies in, or the two it lies between.
  const along = (c: readonly number[], i: number, j: number): [number, number] => {
    const [p, q] = [P[i]!.at, P[j]!.at];
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const l2 = d[0]! * d[0]! + d[1]! * d[1]! + d[2]! * d[2]! || 1;
    const t = Math.min(1, Math.max(0, ((c[0]! - p[0]) * d[0]! + (c[1]! - p[1]) * d[1]! + (c[2]! - p[2]) * d[2]!) / l2));
    return [t, Math.hypot(c[0]! - p[0] - d[0]! * t, c[1]! - p[1] - d[1]! * t, c[2]! - p[2] - d[2]! * t)];
  };
  const at = (v: number) => [seen[v * 3]!, seen[v * 3 + 1]!, seen[v * 3 + 2]!];
  const pairA = new Int16Array(n);
  const pairB = new Int16Array(n);
  for (let v = 0; v < n; v++) {
    const mine = own[v]! >= 0 ? order[own[v]!]! : -1;
    if (mine >= 0) {
      pairA[v] = pairB[v] = mine;
      continue;
    }
    const c = at(v);
    let best = Infinity;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const off = along(c, i, j)[1];
      if (off < best) [best, pairA[v], pairB[v]] = [off, i, j];
    }
  }

  // A face is drawn between one pair of colours, so the edge crosses it cleanly. Where its corners disagree (three
  // colours meeting), the pair that fits them best is taken, and a corner shared with a face of another pair is
  // given a point of its own there.
  const from: number[] = [];
  const a: number[] = [];
  const b: number[] = [];
  const t: number[] = [];
  const made = new Map<number, number>();
  const out = new Uint32Array(faces.length);
  const corner = (v: number, i: number, j: number): number => {
    const key = (v * 16 + i) * 16 + j;
    const known = made.get(key);
    if (known !== undefined) return known;
    from.push(v);
    a.push(...P[i]!.lin);
    b.push(...P[j]!.lin);
    t.push(i === j ? 0 : along(at(v), i, j)[0]);
    made.set(key, from.length - 1);
    return from.length - 1;
  };
  for (let f = 0; f < faces.length; f += 3) {
    const vs = [faces[f]!, faces[f + 1]!, faces[f + 2]!];
    const inks = new Set<number>();
    for (const v of vs) inks.add(pairA[v]!).add(pairB[v]!);
    let [i, j] = [pairA[vs[0]!]!, pairB[vs[0]!]!];
    if (inks.size === 1) j = i;
    else {
      const all = [...inks].sort((x, y) => x - y);
      let best = Infinity;
      for (let x = 0; x < all.length; x++) for (let y = x + 1; y < all.length; y++) {
        const off = vs.reduce((sum, v) => sum + along(at(v), all[x]!, all[y]!)[1], 0);
        if (off < best) [best, i, j] = [off, all[x]!, all[y]!];
      }
    }
    for (let e = 0; e < 3; e++) out[f + e] = corner(vs[e]!, i, j);
  }

  const g = new BufferGeometry();
  for (const name of Object.keys(geometry.attributes)) {
    const src = geometry.getAttribute(name) as BufferAttribute;
    const size = src.itemSize;
    const data = new Float32Array(from.length * size);
    for (let k = 0; k < from.length; k++) for (let c = 0; c < size; c++) data[k * size + c] = (src.array as Float32Array)[from[k]! * size + c]!;
    g.setAttribute(name, new BufferAttribute(data, size));
  }
  g.setIndex(new BufferAttribute(out, 1));
  for (const group of geometry.groups) g.addGroup(group.start, group.count, group.materialIndex);
  g.setAttribute("inkA", new BufferAttribute(new Float32Array(a), 3));
  g.setAttribute("inkB", new BufferAttribute(new Float32Array(b), 3));
  g.setAttribute("inkT", new BufferAttribute(new Float32Array(t), 1));
  g.boundingSphere = geometry.boundingSphere;
  g.boundingBox = geometry.boundingBox;
  return g;
}
