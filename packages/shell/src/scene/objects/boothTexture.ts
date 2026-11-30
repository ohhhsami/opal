// What a phone booth shows, drawn on canvases: the sign on its roof (the channel's icon, and the face of who is at
// the other end, or the first letters of their name) and the bubble beside it with the latest line.
// No three.js here beyond the textures. Design: plan/30-reaching-others.md, "In the room".
import { CanvasTexture, LinearFilter, SRGBColorSpace } from "three/webgpu";
import { iconSvg, loadIcon } from "../../icons.ts";
import type { RoomCall } from "../../types.ts";

export const SIGN = { w: 256, h: 128 };
export const BUBBLE = { w: 512, h: 224 };

export function canvasTexture(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; texture: CanvasTexture } {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  return { canvas, ctx: canvas.getContext("2d")!, texture };
}

const images = new Map<string, Promise<HTMLImageElement | null>>();
function image(src: string): Promise<HTMLImageElement | null> {
  let hit = images.get(src);
  if (!hit) {
    hit = new Promise((done) => {
      const img = new Image();
      img.onload = () => done(img);
      img.onerror = () => done(null);
      img.src = src;
    });
    images.set(src, hit);
    // Faces change rarely; a few dozen is plenty to keep.
    if (images.size > 40) images.delete(images.keys().next().value!);
  }
  return hit;
}

async function iconImage(name: string): Promise<HTMLImageElement | null> {
  const art = await loadIcon(name);
  return art ? image(`data:image/svg+xml;utf8,${encodeURIComponent(iconSvg(art, 'fill="#ffffff"'))}`) : null;
}

/** Up to two letters for a name: its first two words' first letters, or its first two letters. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? "").slice(0, 2);
  return letters.toUpperCase() || "?";
}

/** A soft colour of its own for a name with no picture, the same every time. */
export function nameColor(name: string): string {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return `hsl(${(h >>> 0) % 360} 72% 62%)`;
}

const round = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
};

/** The sign: a white plaque, the channel's icon on its colour at left, the face at right. */
export async function drawSign(ctx: CanvasRenderingContext2D, call: RoomCall, font: string): Promise<void> {
  const { w, h } = SIGN;
  const [icon, face] = await Promise.all([iconImage(call.icon), call.picture ? image(call.picture) : Promise.resolve(null)]);
  ctx.clearRect(0, 0, w, h);
  ctx.shadowColor = "rgba(120, 70, 200, 0.22)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  round(ctx, 10, 10, w - 20, h - 20, (h - 20) / 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.shadowColor = "transparent";
  const r = (h - 20) / 2 - 8;
  const cy = h / 2;
  const lx = 10 + 8 + r;
  const rx = w - 10 - 8 - r;
  // The channel: its icon, white, on a disc of its colour.
  ctx.beginPath();
  ctx.arc(lx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = call.tint;
  ctx.fill();
  if (icon) ctx.drawImage(icon, lx - r * 0.58, cy - r * 0.58, r * 1.16, r * 1.16);
  // Between them, a small arrow the way the line is going.
  ctx.fillStyle = "#c9b8ff";
  ctx.beginPath();
  const mx = w / 2, s = call.dir === "out" ? 1 : -1;
  ctx.moveTo(mx - 9 * s, cy - 11);
  ctx.lineTo(mx + 9 * s, cy);
  ctx.lineTo(mx - 9 * s, cy + 11);
  ctx.closePath();
  ctx.fill();
  // Who: their picture in a circle, or their first letters on a colour of their own.
  ctx.save();
  ctx.beginPath();
  ctx.arc(rx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (face) {
    const k = Math.max((r * 2) / face.width, (r * 2) / face.height);
    ctx.drawImage(face, rx - (face.width * k) / 2, cy - (face.height * k) / 2, face.width * k, face.height * k);
  } else {
    ctx.fillStyle = nameColor(call.name);
    ctx.fillRect(rx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${Math.round(r * 0.9)}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials(call.name), rx, cy + 2);
  }
  ctx.restore();
}

/** Words broken into at most `max` lines that fit `width`, the last ending in an ellipsis when cut. */
export function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const out: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width || !line) { line = next; continue; }
    out.push(line);
    line = word;
    if (out.length === max) break;
  }
  if (out.length < max && line) out.push(line);
  const cut = out.length === max && out.join(" ").length < text.replace(/\s+/g, " ").trim().length;
  if (cut) {
    let last = out[max - 1]!;
    while (last && ctx.measureText(`${last}…`).width > width) last = last.slice(0, -1);
    out[max - 1] = `${last.trimEnd()}…`;
  }
  return out;
}

/**
 * The bubble: the latest line, three lines at most. It sits left of the booth, its tail pointing right, to it. A line going out is white;
 * one coming in takes the channel's colour.
 */
export function drawBubble(ctx: CanvasRenderingContext2D, call: RoomCall, font: string): number {
  const { w, h } = BUBBLE;
  ctx.clearRect(0, 0, w, h);
  const size = 30;
  ctx.font = `500 ${size}px ${font}`;
  const pad = 26, tail = 22;
  const lines = wrap(ctx, call.text, w - pad * 2 - tail - 20, 3);
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 40);
  const bw = Math.min(w - tail - 20, widest + pad * 2);
  const bh = lines.length * size * 1.3 + pad * 1.4;
  const x = w - tail - 10 - bw, y = (h - bh) / 2;
  const fill = call.dir === "in" ? call.tint : "#ffffff";
  ctx.shadowColor = "rgba(120, 70, 200, 0.24)";
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 5;
  round(ctx, x, y, bw, bh, 26);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + bw - 4, h / 2 - 12);
  ctx.lineTo(x + bw + tail - 6, h / 2 + 10);
  ctx.lineTo(x + bw - 10, h / 2 + 10);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = call.dir === "in" ? "#ffffff" : "#231d3d";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  lines.forEach((l, i) => ctx.fillText(l, x + pad, y + pad * 0.7 + size * 0.65 + i * size * 1.3));
  return x / w;
}
