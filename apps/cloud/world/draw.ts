// Pictures drawn on a 2D canvas and used as textures: soft pill labels, glows, icons. White, colour and ink: no
// outline is drawn round anything.
import * as THREE from "three";
import { watchAppearance } from "../frame/appearance.ts";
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

type Paper = { surface: string; ink: string; muted: string };

/** In-world labels and cards use the same paper and ink as the panel, including ones already in view. */
export function paperTexture(g: CanvasRenderingContext2D, paint: (paper: Paper) => void): THREE.CanvasTexture {
  const texture = textureOf(g.canvas);
  const stop = watchAppearance(() => {
    const css = getComputedStyle(document.documentElement);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    g.save();
    paint({ surface: css.getPropertyValue("--egg-surface"), ink: css.getPropertyValue("--egg-ink"), muted: css.getPropertyValue("--egg-ink-2") });
    g.restore();
    texture.needsUpdate = true;
  });
  texture.addEventListener("dispose", stop);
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

/** A drawn label and how large it came out, in pixels: whoever hangs it sizes it in the world from these. */
export type Label = { texture: THREE.CanvasTexture; width: number; height: number };

/**
 * A soft pill: white, fully rounded, no outline, a shadow in its own colour, the words in ink. `mark` goes before
 * the words in the colour: a dot for a person, `#` for a topic. `under` is a second, quieter line. `ink` is the
 * colour of the words when it is not the page's ink, and `most` how many letters are kept.
 */
export function pillTexture(text: string, colour: string, opts: { mark?: "dot" | "hash"; under?: string; size?: number; ink?: string; most?: number } = {}): Label {
  const size = opts.size ?? 56;
  const most = opts.most ?? 24;
  const shown = text.length > most ? `${text.slice(0, most - 1)}…` : text;
  const { g: ruler } = canvasOf(1, 1);
  ruler.font = `700 ${size}px ${FONT}`;
  const words = ruler.measureText(shown).width;
  ruler.font = `600 ${size * 0.56}px ${FONT}`;
  const below = opts.under ? ruler.measureText(opts.under).width : 0;
  const mark = opts.mark ? size * 0.74 : 0;
  const pad = size * 0.62, margin = size * 0.5;
  const high = size * (opts.under ? 2.25 : 1.62);
  const wide = Math.max(words + mark, below) + pad * 2;
  const { canvas, g } = canvasOf(Math.ceil(wide + margin * 2), Math.ceil(high + margin * 2));
  const texture = paperTexture(g, (paper) => {
    g.save();
    g.shadowColor = `${colour}59`;
    g.shadowBlur = size * 0.34;
    g.shadowOffsetY = size * 0.14;
    g.fillStyle = paper.surface;
    roundRect(g, margin, margin, wide, high, opts.under ? size * 0.7 : high / 2);
    g.fill();
    g.restore();
    const left = margin + (wide - (words + mark)) / 2;
    const line = margin + (opts.under ? size * 0.82 : high / 2);
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.font = `700 ${size}px ${FONT}`;
    g.fillStyle = colour;
    if (opts.mark === "dot") { g.beginPath(); g.arc(left + size * 0.22, line, size * 0.2, 0, Math.PI * 2); g.fill(); }
    if (opts.mark === "hash") g.fillText("#", left, line + size * 0.04);
    g.fillStyle = opts.ink ?? paper.ink;
    g.fillText(shown, left + mark, line + size * 0.04);
    if (opts.under) {
      g.font = `600 ${size * 0.56}px ${FONT}`;
      g.fillStyle = paper.muted;
      g.textAlign = "center";
      g.fillText(opts.under, margin + wide / 2, margin + size * 1.62);
    }
  });
  return { texture, width: canvas.width, height: canvas.height };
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
