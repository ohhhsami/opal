// Something to go by when a creature is made (plan/37-creatures.md): another creature, or any 3D model in a
// common file. A hatchling cannot see a model, so this looks at it for it: pictures from four sides, its
// outline as a grid, its colours, how wide it is at each height, and a rough of it as a creature document.
// No framework. A reference is looked at, never taken as it is: a model becomes a creature only by being written.
import type { CreatureDoc, CreatureRef } from "@egg/schema/creature";
import { Box3, BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, Vector3 } from "three/webgpu";
import type { Material, Object3D, Texture } from "three/webgpu";
import { picturesOf, PICTURE_SPAN, VIEWS } from "./portraits.ts";
import type { View } from "./portraits.ts";
import type { Look } from "./scene/objects/looks/look.ts";
import { makeCreature } from "./scene/objects/pets/creature.ts";
import { bands, describeCreature, describeModel, palette, roughCreature, silhouette, toByte } from "./scene/objects/pets/measure.ts";
import type { Band, Share } from "./scene/objects/pets/measure.ts";
import { resolveCreature } from "./scene/objects/pets/packs.ts";

/** The files a model can be read from. */
export const REFERENCE_FILES = [".glb", ".gltf", ".vrm", ".obj", ".stl", ".ply", ".fbx"] as const;

export type Reference = {
  name: string;
  /** A creature document is its own reference. Anything else is a model, known only by how it looks. */
  kind: "creature" | "model";
  /** How wide, tall and deep it is once it is one unit tall. */
  size: [number, number, number];
  colours: Share[];
  bands: Band[];
  /** Its outline from the front and from its left side (front to the right), rows of `#` and `.`, top first. */
  front: string[];
  side: string[];
  /** Pictures as PNG data URLs, for whoever can look. */
  views: Record<View, string>;
  /** All of the above in words, to hand a hatchling with the pictures. */
  notes: string;
  /** The creature itself when it is one. */
  doc?: CreatureDoc;
  /** A rough of a model as a creature document: somewhere to start writing from. */
  rough?: CreatureDoc;
};

const GRID = 12;

/** Points over the surface of everything shown, with each one's colour in 0 to 255. */
function sample(root: Object3D, most = 24000): { points: number[]; rgb: number[] } {
  root.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  root.traverseVisible((o) => {
    if ((o as Mesh).isMesh && (o as Mesh).geometry.getAttribute("position")) meshes.push(o as Mesh);
  });
  const total = meshes.reduce((n, m) => n + m.geometry.getAttribute("position").count, 0);
  const step = Math.max(1, Math.ceil(total / most));
  const points: number[] = [];
  const rgb: number[] = [];
  const v = new Vector3();
  const tints = new Map<Texture, { data: Uint8ClampedArray; n: number } | null>();
  for (const mesh of meshes) {
    const g = mesh.geometry;
    const pos = g.getAttribute("position");
    const own = g.getAttribute("color");
    const uv = g.getAttribute("uv");
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material & { color?: Color; map?: Texture | null };
    const base = material?.color ?? new Color(1, 1, 1);
    const map = material?.map ?? null;
    if (map && !tints.has(map)) tints.set(map, pixels(map));
    const tint = map ? tints.get(map) : null;
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      points.push(v.x, v.y, v.z);
      let [r, g2, b] = [base.r, base.g, base.b];
      if (own) [r, g2, b] = [r * own.getX(i), g2 * own.getY(i), b * own.getZ(i)];
      if (tint && uv) {
        // The picture wrapped round it, where this point is on it.
        const x = Math.min(tint.n - 1, Math.max(0, Math.floor((((uv.getX(i) % 1) + 1) % 1) * tint.n)));
        const y = Math.min(tint.n - 1, Math.max(0, Math.floor((((uv.getY(i) % 1) + 1) % 1) * tint.n)));
        const at = (y * tint.n + x) * 4;
        rgb.push((tint.data[at]! * toByte(base.r)) / 255, (tint.data[at + 1]! * toByte(base.g)) / 255, (tint.data[at + 2]! * toByte(base.b)) / 255);
      } else rgb.push(toByte(r), toByte(g2), toByte(b));
    }
  }
  return { points, rgb };
}

/** A texture's picture as pixels, small. Null when it cannot be read. */
function pixels(map: Texture): { data: Uint8ClampedArray; n: number } | null {
  try {
    const n = 64;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = n;
    const pen = canvas.getContext("2d", { willReadFrequently: true })!;
    pen.drawImage(map.image as CanvasImageSource, 0, 0, n, n);
    return { data: pen.getImageData(0, 0, n, n).data, n };
  } catch {
    return null;
  }
}

/** Stands a model as a creature stands: one unit tall, on the floor, in the middle. */
function stood(model: Object3D, up: "y" | "z", turn: number): Group {
  const upright = new Group();
  upright.add(model);
  if (up === "z") upright.rotation.x = -Math.PI / 2;
  upright.rotation.y = turn;
  const box = new Box3().setFromObject(upright, true);
  const tall = Math.max(1e-6, box.max.y - box.min.y);
  const whole = new Group();
  upright.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  whole.add(upright);
  whole.scale.setScalar(1 / tall);
  const out = new Group();
  out.add(whole);
  return out;
}

async function measured(name: string, build: Parameters<typeof picturesOf>[0], doc?: CreatureDoc): Promise<Reference> {
  let taken: { points: number[]; rgb: number[] } = { points: [], rgb: [] };
  const seen = await picturesOf((mats) => {
    const object = build(mats);
    taken = sample(object);
    return object;
  });
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < taken.points.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3]!, taken.points[i]!);
    hi[i % 3] = Math.max(hi[i % 3]!, taken.points[i]!);
  }
  const size: Reference["size"] = [hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!];
  const of = bands(taken.points, taken.rgb);
  const colours = palette(taken.rgb);
  const front = silhouette(seen.front.alpha, seen.front.size, seen.front.size, GRID, GRID);
  const side = silhouette(seen.side.alpha, seen.side.size, seen.side.size, GRID, GRID);
  const views = Object.fromEntries(VIEWS.map((v) => [v, seen[v].url])) as Record<View, string>;
  const grids = [`From the front (left to right, top first, each cell ${Math.round((PICTURE_SPAN / GRID) * 1000) / 1000} of its height):`, ...front, "From its left side (front to the right):", ...side];
  if (doc) return { name, kind: "creature", size, colours, bands: of, front, side, views, doc, notes: [describeCreature(doc), `Colours: ${colours.map((c) => `${c.colour} ${Math.round(c.share * 100)}%`).join(", ")}.`, ...grids].join("\n") };
  return { name, kind: "model", size, colours, bands: of, front, side, views, rough: roughCreature(name, of), notes: describeModel(name, size, colours, of, front, side) };
}

/**
 * A creature to go by: one of the page's own by reference, or a document. One written in code (the ten, a
 * Monster) has no document, so it is looked at as a model is and comes with a rough.
 */
export function referenceOf(what: CreatureRef | CreatureDoc, look?: Look): Promise<Reference> {
  const doc = typeof what === "string" ? resolveCreature(what).doc : what;
  const name = doc?.name || (typeof what === "string" ? what : "a creature");
  return measured(name, (mats) => {
    const c = makeCreature(what, doc?.wings ? 4 : 2, mats, { look });
    c.play("stand");
    c.tick(0, { busy: false, hover: false, still: true });
    c.group.scale.setScalar(1 / c.height);
    const held = new Group();
    held.add(c.group);
    return held;
  }, doc);
}

/** Reads a model from a file's bytes. Throws, in plain words, when it is a kind of file it cannot read. */
export async function readModel(data: ArrayBuffer, name: string): Promise<Object3D> {
  const kind = name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? "";
  const text = () => new TextDecoder().decode(data);
  if (kind === ".glb" || kind === ".gltf" || kind === ".vrm") {
    const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/libs/meshopt_decoder.module.js")]);
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    try {
      const read = await loader.parseAsync(data, "");
      // The older kind of VRM faces the other way.
      if ((read.parser.json.extensionsUsed as string[] | undefined)?.includes("VRM")) read.scene.rotation.y = Math.PI;
      return read.scene;
    } catch (e) {
      throw new Error(/draco/i.test(String(e)) ? "This file is packed with Draco, which Opal does not unpack. Save it again without, and it will read." : `This file could not be read as glTF${kind === ".gltf" ? " (a .gltf with files beside it has to be one .glb)" : ""}.`);
    }
  }
  if (kind === ".obj") return new (await import("three/examples/jsm/loaders/OBJLoader.js")).OBJLoader().parse(text());
  if (kind === ".fbx") return new (await import("three/examples/jsm/loaders/FBXLoader.js")).FBXLoader().parse(data, "");
  if (kind === ".stl" || kind === ".ply") {
    const geometry: BufferGeometry = kind === ".stl" ? new (await import("three/examples/jsm/loaders/STLLoader.js")).STLLoader().parse(data) : new (await import("three/examples/jsm/loaders/PLYLoader.js")).PLYLoader().parse(data);
    // A file may keep its numbers wider than a picture can be drawn from.
    for (const [key, a] of Object.entries(geometry.attributes)) if (!(a.array instanceof Float32Array) && !a.normalized) geometry.setAttribute(key, new BufferAttribute(Float32Array.from(a.array as ArrayLike<number>), a.itemSize));
    if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
    return new Mesh(geometry, new MeshStandardMaterial({ color: new Color(geometry.getAttribute("color") ? "#ffffff" : "#ffc94d"), vertexColors: !!geometry.getAttribute("color"), roughness: 0.8 }));
  }
  throw new Error(`Opal reads ${REFERENCE_FILES.join(", ")}. This is ${kind || "none of them"}.`);
}

/**
 * A 3D model in a file, to go by. `up` is which way is up in it (most say y; many printed and scanned ones say
 * z), and `turn` turns it to face the front, in radians.
 */
export async function referenceFromFile(file: Blob | ArrayBuffer, name: string, opts: { up?: "y" | "z"; turn?: number } = {}): Promise<Reference> {
  const data = file instanceof Blob ? await file.arrayBuffer() : file;
  const model = await readModel(data, name);
  const short = name.replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]+$/i, "") || "model";
  try {
    return await measured(short, () => stood(model, opts.up ?? "y", opts.turn ?? 0));
  } finally {
    model.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const material of Array.isArray(m.material) ? m.material : [m.material]) {
        (material as Material & { map?: Texture | null }).map?.dispose();
        material.dispose();
      }
    });
  }
}
