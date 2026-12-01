// What a built thing is made of (plan/36-own-worlds.md): a colour, one of eight textures drawn here on a small
// canvas and tinted by that colour, and how much it glows. One tile of a texture covers one block. Shades lean
// towards the page's ink and towards white, never towards black: nothing here is grey. The stuff itself is the
// room's: lacquer for plain colour, tiles, metal and glass; felt for grass, wood, wall, stone and cloth.
import * as THREE from "three";
import { BLOCK, type Material, type Texture } from "@egg/schema/own-world";
import { STYLE } from "../config.ts";
import { canvasOf } from "../draw.ts";
import type { V3 } from "./model.ts";

const TILE = 128;
const hex = (c: string): [number, number, number] => { const n = parseInt(/^#[0-9a-f]{6}$/i.test(c) ? c.slice(1) : "ffffff", 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** One colour a part of the way to another. */
export function mix(from: string, to: string, t: number): string {
  const a = hex(from), b = hex(to);
  return `#${a.map((v, i) => Math.round(v + (b[i]! - v) * t).toString(16).padStart(2, "0")).join("")}`;
}

function paint(texture: Texture, colour: string): HTMLCanvasElement {
  const { canvas, g } = canvasOf(TILE, TILE);
  const dark = mix(colour, STYLE.outline, 0.2), darker = mix(colour, STYLE.outline, 0.36), light = mix(colour, STYLE.white, 0.24), bright = mix(colour, STYLE.white, 0.42);
  g.fillStyle = colour;
  g.fillRect(0, 0, TILE, TILE);
  switch (texture) {
    case "grass":
      for (let y = 0, row = 0; y < TILE; y += 16, row += 1) for (let x = 0; x < TILE; x += 8) {
        g.fillStyle = dark;
        g.fillRect(x + (row % 2 ? 2 : 0), y, 2, 6);
        g.fillRect(x + 4, y + 5, 2, 8);
        if ((x / 8 + row) % 3 === 0) { g.fillStyle = bright; g.fillRect(x + 1, y + 9, 1, 5); }
      }
      break;
    case "wood":
      for (let y = 0, row = 0; y < TILE; y += 16, row += 1) {
        g.fillStyle = row % 2 ? dark : light;
        g.fillRect(0, y, TILE, 14);
        g.fillStyle = darker;
        g.fillRect(0, y + 14, TILE, 2);
        g.strokeStyle = darker;
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(0, y + 5);
        g.bezierCurveTo(24, y + 2, 44, y + 10, 72, y + 6);
        g.bezierCurveTo(92, y + 2, 108, y + 9, TILE, y + 5);
        g.stroke();
        g.beginPath();
        g.arc(18 + ((row * 37) % 90), y + 7, 2.5, 0, Math.PI * 2);
        g.stroke();
      }
      break;
    case "floor":
      for (let y = 0; y < TILE; y += 32) for (let x = 0; x < TILE; x += 32) {
        g.fillStyle = (x + y) % 64 ? light : colour;
        g.fillRect(x + 1, y + 1, 30, 30);
      }
      // The joints between tiles are a breath of the colour's shade, never a grey line.
      g.fillStyle = mix(colour, STYLE.outline, 0.07);
      for (let v = 0; v < TILE; v += 32) { g.fillRect(v, 0, 1, TILE); g.fillRect(v + 31, 0, 1, TILE); g.fillRect(0, v, TILE, 1); g.fillRect(0, v + 31, TILE, 1); }
      break;
    case "wall":
      g.fillStyle = darker;
      g.fillRect(0, 0, TILE, TILE);
      for (let y = 0, row = 0; y < TILE; y += 16, row += 1) for (let x = row % 2 ? -16 : 0; x < TILE; x += 32) {
        g.fillStyle = row % 2 ? dark : light;
        g.fillRect(x + 1, y + 1, 30, 14);
      }
      break;
    case "stone":
      for (let i = 0; i < 80; i += 1) { g.fillStyle = i % 4 ? light : bright; g.fillRect((17 * i) % 124, (29 * i) % 124, 1 + (i % 3), 1 + (i % 3)); }
      g.strokeStyle = dark;
      g.lineWidth = 1.2;
      for (let i = 0; i < 14; i += 1) {
        const x = 4 + ((11 * i) % 106), y = 4 + ((23 * i) % 114);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 8, y + 5);
        g.lineTo(x + 14, y + 1);
        g.stroke();
      }
      break;
    case "metal":
      g.fillStyle = mix(colour, STYLE.white, 0.1);
      g.fillRect(0, 0, TILE, TILE);
      g.strokeStyle = bright;
      g.lineWidth = 2;
      for (let x = -TILE; x < TILE; x += 16) { g.beginPath(); g.moveTo(x, TILE); g.lineTo(x + TILE, 0); g.stroke(); }
      g.fillStyle = dark;
      for (let y = 8; y < TILE; y += 16) g.fillRect(0, y, TILE, 1);
      break;
    case "fabric":
      g.fillStyle = dark;
      for (let v = 0; v < TILE; v += 8) { g.fillRect(v, 0, 1, TILE); g.fillRect(0, v, TILE, 1); }
      g.fillStyle = light;
      for (let y = 4; y < TILE; y += 8) for (let x = 4; x < TILE; x += 8) g.fillRect(x, y, 1, 1);
      break;
    case "glass":
      g.fillStyle = mix(colour, STYLE.white, 0.5);
      g.fillRect(0, 0, TILE, TILE);
      g.strokeStyle = "rgba(255,255,255,0.8)";
      g.lineWidth = 3;
      for (const [y0, y1] of [[40, 8], [104, 72]] as const) { g.beginPath(); g.moveTo(0, y0); g.lineTo(TILE, y1); g.stroke(); }
      break;
    default:
  }
  return canvas;
}

// A tile is drawn once for each texture and colour, and kept for the page's life.
const tiles = new Map<string, THREE.CanvasTexture>();
function tileOf(texture: Texture, colour: string): THREE.CanvasTexture | null {
  if (texture === "none") return null;
  const key = `${texture}:${colour}`;
  let tile = tiles.get(key);
  if (!tile) {
    tile = new THREE.CanvasTexture(paint(texture, colour));
    tile.colorSpace = THREE.SRGBColorSpace;
    tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
    tile.anisotropy = 4;
    tile.userData.kept = true;
    tiles.set(key, tile);
  }
  return tile;
}

export type Made = THREE.MeshPhysicalMaterial;
/** Which textures are glossy. The rest are soft. */
const LACQUER = new Set<Texture>(["none", "floor", "metal", "glass"]);
/**
 * The material of a thing. `repeat` is how many tiles go across and up when the shape's own picture coordinates
 * run 0 to 1 once (a ball, a panel); a box carries its tiling in its geometry instead (`tiledBox`). `ghost`: hidden
 * in play, and shown faint to whoever builds.
 */
export function materialOf(m: Material, opts: { repeat?: [number, number]; ghost?: boolean; both?: boolean } = {}): Made {
  const tile = tileOf(m.texture, m.color);
  let map: THREE.Texture | null = tile;
  if (tile && opts.repeat) {
    map = tile.clone();
    map.repeat.set(Math.max(1, Math.round(opts.repeat[0])), Math.max(1, Math.round(opts.repeat[1])));
    map.needsUpdate = true;
  }
  const glass = m.texture === "glass";
  const glow = Math.min(1.6, Math.max(0, m.glow)) * 0.6;
  const gloss = LACQUER.has(m.texture);
  const made = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(map ? STYLE.white : m.color), map, metalness: 0,
    // Lacquer: a clear coat over the colour. Felt: no coat, and a sheen of its own colour where the light grazes.
    roughness: gloss ? 0.3 : 0.9, clearcoat: gloss ? 1 : 0, clearcoatRoughness: 0.14,
    sheen: gloss ? 0 : 0.7, sheenRoughness: 0.6, sheenColor: new THREE.Color(m.color).lerp(new THREE.Color(STYLE.white), 0.45),
    emissive: new THREE.Color(glow > 0 ? m.color : "#000000"), emissiveIntensity: glow, emissiveMap: glow > 0 ? map : null,
    transparent: glass || opts.ghost === true, opacity: opts.ghost ? 0.36 : glass ? 0.56 : 1, depthWrite: !(glass || opts.ghost),
    side: opts.both || glass ? THREE.DoubleSide : THREE.FrontSide,
  });
  return made;
}
/** Frees a material made here. The tiles it shares stay. */
export function freeMaterial(material: THREE.Material): void {
  const map = (material as Made).map;
  if (map && !map.userData.kept) map.dispose();
  material.dispose();
}
export const materialKey = (m: Material): string => `${m.color}|${m.texture}|${m.glow}`;

/** A box one unit each way whose faces tile a texture once a block when it is scaled to `size`. */
export function tiledBox(size: V3): THREE.BoxGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const uv = box.getAttribute("uv") as THREE.BufferAttribute;
  const n = (v: number): number => Math.max(0.2, v / BLOCK);
  // Faces come in this order, four corners each: +x, -x, +y, -y, +z, -z.
  const across = [n(size.z), n(size.z), n(size.x), n(size.x), n(size.x), n(size.x)];
  const up = [n(size.y), n(size.y), n(size.z), n(size.z), n(size.y), n(size.y)];
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * across[i >> 2]!, uv.getY(i) * up[i >> 2]!);
  uv.needsUpdate = true;
  return box;
}
