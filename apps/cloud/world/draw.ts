// Pictures drawn on a 2D canvas and used as textures: sticker labels, soft glows, icons. Also the two materials the
// world's bodies are made of: a toon white, and the back-face shell that outlines it.
import * as THREE from "three";
import { STYLE } from "./config.ts";
import { ICON_PATHS, type IconName } from "./icon-paths.ts";

export const FONT = '"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif';

export function canvasOf(width: number, height: number): { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, g: canvas.getContext("2d")! };
}
export function textureOf(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + radius, y);
  g.arcTo(x + w, y, x + w, y + h, radius);
  g.arcTo(x + w, y + h, x, y + h, radius);
  g.arcTo(x, y + h, x, y, radius);
  g.arcTo(x, y, x + w, y, radius);
  g.closePath();
}

/** Breaks text into lines that fit. The last line allowed ends in an ellipsis when there is more. */
export function wrap(g: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (g.measureText(next).width <= maxWidth || !line) { line = next; continue; }
    lines.push(line);
    line = word;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && line) lines.push(line);
  const cut = lines.length === maxLines && words.join(" ").length > lines.join(" ").length;
  let last = lines[lines.length - 1] ?? "";
  if (cut || g.measureText(last).width > maxWidth) {
    while (last && g.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last.trimEnd()}…`;
  }
  return lines;
}

/** Draws one of the page's icons into a square at (x, y), in one colour. */
export function drawIcon(g: CanvasRenderingContext2D, name: IconName, x: number, y: number, size: number, colour: string): void {
  g.save();
  g.translate(x, y);
  g.scale(size / 20, size / 20);
  g.fillStyle = colour;
  for (const d of ICON_PATHS[name]) g.fill(new Path2D(d), "evenodd");
  g.restore();
}

/** An icon for the panel, as markup. It takes the text colour. */
export function iconSvg(name: IconName, size = 18): string {
  return `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true">${ICON_PATHS[name].map((d) => `<path fill="currentColor" fill-rule="evenodd" d="${d}"/>`).join("")}</svg>`;
}

/** A sticker: `#name` in white with a thick coloured edge and a bar under it. For topics and people. */
export function labelTexture(text: string, colour: string): THREE.CanvasTexture {
  const { canvas, g } = canvasOf(768, 160);
  const shown = `#${text.length > 24 ? `${text.slice(0, 23)}…` : text}`;
  g.font = `800 72px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.strokeStyle = STYLE.outline;
  g.lineWidth = 23;
  g.strokeText(shown, 384, 70, 720);
  g.strokeStyle = colour;
  g.lineWidth = 18;
  g.strokeText(shown, 384, 70, 720);
  g.fillStyle = STYLE.white;
  g.fillText(shown, 384, 70, 720);
  const width = Math.min(620, g.measureText(shown).width);
  g.fillStyle = colour;
  roundRect(g, 384 - width / 2, 128, width, 12, 6);
  g.fill();
  return textureOf(canvas);
}

/** A soft round glow: a filled disc, a ring, and light falling off round it. */
export function glowTexture(fill: string, stroke: string, glow: string): THREE.CanvasTexture {
  const { canvas, g } = canvasOf(256, 256);
  const halo = g.createRadialGradient(128, 128, 20, 128, 128, 126);
  halo.addColorStop(0, glow);
  halo.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = halo;
  g.fillRect(0, 0, 256, 256);
  g.beginPath();
  g.arc(128, 128, 78, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = stroke;
  g.stroke();
  return textureOf(canvas);
}

/** A plain soft dot, for something too far to draw. */
export function dotTexture(colour: string): THREE.CanvasTexture {
  const { canvas, g } = canvasOf(64, 64);
  const fall = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  fall.addColorStop(0, colour);
  fall.addColorStop(0.5, `${colour}aa`);
  fall.addColorStop(1, `${colour}00`);
  g.fillStyle = fall;
  g.fillRect(0, 0, 64, 64);
  return textureOf(canvas);
}

let ramp: THREE.DataTexture | null = null;
/** The four steps of light a toon body has: white, and three paler blues in its shade. Never grey. One texture for all of them. */
export function toonRamp(): THREE.DataTexture {
  if (ramp) return ramp;
  ramp = new THREE.DataTexture(new Uint8Array([214, 220, 244, 255, 232, 236, 252, 255, 246, 248, 255, 255, 255, 255, 255, 255]), 4, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  return ramp;
}
export const toon = (colour: string): THREE.MeshToonMaterial => new THREE.MeshToonMaterial({ color: new THREE.Color(colour), gradientMap: toonRamp(), transparent: true });

/** The outline of a body: the same shape a little larger, drawn inside out in one flat colour. */
export function outlineOf(geometry: THREE.BufferGeometry, colour: string, scale = 1.08): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const shell = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(colour), side: THREE.BackSide, transparent: true, fog: false }));
  shell.scale.setScalar(scale);
  return shell;
}

/** Loads a picture for a texture. Null when it cannot be had: the caller draws without it. */
export function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}
