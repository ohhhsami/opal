// Where an open topic's cards stand: a wall of rows on the far side of the topic from its pillar, centred on the
// topic's height, each lower row stepped further out. Where the world itself put the things is only their home.
import * as THREE from "three";
import { clamp, hash } from "./config.ts";

export type WallItem = { key: string; width: number; height: number };
type Row = { items: WallItem[]; width: number; height: number };

const ACROSS = 2.6;
const DOWN = 3.2;
const FLOOR = 1.5;

/** The level direction from a pillar's axis out through its topic. Without a pillar, one fixed by the topic's id. */
export function outwardOf(tag: { id: string; x: number; z: number }, pillar: { x: number; z: number } | undefined): THREE.Vector3 {
  const out = new THREE.Vector3();
  if (pillar) out.set(tag.x - pillar.x, 0, tag.z - pillar.z);
  if (out.lengthSq() < 0.0001) {
    const angle = ((hash(tag.id) % 360) * Math.PI) / 180;
    return out.set(Math.cos(angle), 0, Math.sin(angle));
  }
  return out.normalize();
}

/** Cards in order, filled into rows about as wide as the whole is tall. */
function rowsOf(items: WallItem[]): { rows: Row[]; widest: number; tallest: number } {
  const widest = Math.max(...items.map((i) => i.width));
  const tallest = Math.max(...items.map((i) => i.height));
  const area = items.reduce((sum, i) => sum + (i.width + ACROSS) * (i.height + DOWN), 0);
  const target = clamp(Math.sqrt(area * 1.35), widest * 1.35, Math.max(widest * 3.6, 56));
  const rows: Row[] = [];
  let row: Row | null = null;
  for (const item of items) {
    if (row && row.width + ACROSS + item.width > target) { rows.push(row); row = null; }
    if (!row) row = { items: [], width: 0, height: 0 };
    row.width = row.items.length === 0 ? item.width : row.width + ACROSS + item.width;
    row.height = Math.max(row.height, item.height);
    row.items.push(item);
  }
  if (row) rows.push(row);
  return { rows, widest, tallest };
}

/** The base point of each card of a topic that hangs at `at`. Items come in the order they are to be read. */
export function layWall(items: WallItem[], at: THREE.Vector3, outward: THREE.Vector3): Map<string, THREE.Vector3> {
  const places = new Map<string, THREE.Vector3>();
  if (items.length === 0) return places;
  const right = new THREE.Vector3(-outward.z, 0, outward.x).normalize();
  const { rows, widest, tallest } = rowsOf(items);
  const height = rows.reduce((sum, row) => sum + row.height, 0) + Math.max(0, rows.length - 1) * DOWN;
  const first = Math.max(16, 8 + widest * 0.72);
  const step = Math.max(5.2, tallest * 1.05);
  let top = height / 2;
  rows.forEach((row, index) => {
    const middle = at.clone().addScaledVector(outward, first + index * step);
    let across = -row.width / 2;
    for (const item of row.items) {
      places.set(item.key, middle.clone().addScaledVector(right, across + item.width / 2).setY(middle.y + top - item.height / 2));
      across += item.width + ACROSS;
    }
    top -= row.height + DOWN;
  });
  // A card is its picture too, so a wall is tall: one round a low topic is lifted to stand on the floor, not in it.
  const lowest = Math.min(...[...places.values()].map((p) => p.y));
  if (lowest < FLOOR) for (const place of places.values()) place.y += FLOOR - lowest;
  return places;
}
