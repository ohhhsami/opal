// The picture on a bubble: a speech shape with its tail, or a thought, holding words, one large icon or three dots.
// Words get a picture fitted to them, so a short message is a small bubble.
import type * as THREE from "three";
import { STYLE, clamp } from "./config.ts";
import { FONT, canvasOf, drawIcon, textureOf, wrap } from "./draw.ts";
import type { IconName } from "./icon-paths.ts";

export type Said = { text?: string; icon?: IconName; dots?: boolean; thought?: boolean; label?: string };
/** The largest picture words may take, in pixels, and how many lines. */
export type Room = { width: number; height: number; lines?: number };
/** `fitted` is true when the picture was sized to its words: the bubble in the world is then sized to the picture. */
export type Art = { texture: THREE.CanvasTexture; width: number; height: number; fitted: boolean };

const SMALL = { width: 384, height: 280 };
const WORDS = `700 36px ${FONT}`;
const LABEL = `800 30px ${FONT}`;
const LINE = 44;
const LEFT = 64;
const SIDES = 128;
const SPARE = 40;
const LEAST = { width: 244, height: 196 };
const ICON = 118;
const DOTS = 128;

let ruler: CanvasRenderingContext2D | null = null;

/** A word too long for a line is cut into pieces that fit, so an address is not lost to one ellipsis. */
function pieces(g: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  return text.split(" ").map((word) => {
    if (g.measureText(word).width <= maxWidth) return word;
    const cut: string[] = [];
    let piece = "";
    for (const letter of word) {
      if (piece && g.measureText(piece + letter).width > maxWidth) { cut.push(piece); piece = letter; }
      else piece += letter;
    }
    return [...cut, piece].join(" ");
  }).join(" ");
}

/** Where the lines break and how large the picture is. The width is fitted twice over, so short words get a narrow bubble. */
function fit(text: string, label: string, room: Room): { width: number; height: number; lines: string[]; top: number } {
  const g = (ruler ??= canvasOf(1, 1).g);
  const top = label ? 100 : 58;
  const bottom = label ? 108 : 102;
  const capacity = Math.max(1, Math.floor((room.height - bottom - top) / LINE));
  const most = Math.min(capacity, room.lines ?? capacity);
  g.font = LABEL;
  const labelWidth = label ? g.measureText(label).width : 0;
  g.font = WORDS;
  let width = room.width;
  let lines: string[] = [];
  for (let pass = 0; pass < 3; pass += 1) {
    lines = wrap(g, pieces(g, text, width - SIDES), width - SIDES, most);
    if (pass === 2) break;
    const longest = lines.reduce((widest, line) => Math.max(widest, g.measureText(line).width), labelWidth);
    width = clamp(Math.ceil(longest + SIDES + SPARE), Math.min(LEAST.width, room.width), room.width);
  }
  const height = clamp(Math.ceil(top + lines.length * LINE + bottom), Math.min(LEAST.height, room.height), room.height);
  return { width, height, lines, top };
}

/** The speech shape as one outline: a rounded box whose floor runs down into the tail at the lower left. */
function speech(g: CanvasRenderingContext2D, W: number, H: number): void {
  const x = 42, y = 26, w = W - 84, h = H - 90;
  const r = Math.min(54, w / 2, h / 2);
  const floor = y + h;
  // The tail is the triangle (0.34W, H-70) (0.43W, H-32) (0.48W, H-82): these are where its two sides cross the floor.
  const right = W * 0.48 - W * 0.05 * 0.36;
  const left = Math.max(x + r, W * 0.34 + W * 0.09 * (6 / 38));
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, floor, r);
  g.arcTo(x + w, floor, x, floor, r);
  g.lineTo(right, floor);
  g.lineTo(W * 0.43, H - 32);
  g.lineTo(left, floor);
  g.arcTo(x, floor, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Draws a bubble. `colour` is the speaker's: the bar along the top, the icon and the label take it. */
export function bubbleArt(said: Said, colour: string, room: Room): Art {
  const text = said.thought ? "" : (said.text ?? "").replace(/\s+/g, " ").trim();
  const label = (said.label ?? "").trim();
  const fitted = text ? fit(text, label, room) : null;
  const width = fitted?.width ?? SMALL.width;
  const height = fitted?.height ?? SMALL.height;
  const { canvas, g } = canvasOf(width, height);

  g.save();
  g.shadowColor = "rgba(93, 109, 186, 0.22)";
  g.shadowBlur = 18;
  g.shadowOffsetY = 12;
  g.fillStyle = "rgba(255, 255, 255, 0.96)";
  g.strokeStyle = STYLE.outline;
  g.lineWidth = 8;
  if (said.thought) {
    for (const [cx, cy, radius] of [[0.5, 0.45, 0.28], [0.3, 0.76, 0.045], [0.22, 0.88, 0.028]] as const) {
      g.beginPath();
      g.arc(width * cx, height * cy, width * radius, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
  } else {
    speech(g, width, height);
    g.fill();
    g.stroke();
  }
  g.restore();
  g.fillStyle = colour;
  g.fillRect(width * 0.26, 24, width * 0.48, 10);

  if (fitted) {
    g.textAlign = "left";
    g.textBaseline = "top";
    if (label) {
      g.font = LABEL;
      g.fillStyle = colour;
      g.fillText(label, LEFT, 52);
    }
    g.font = WORDS;
    g.fillStyle = STYLE.outline;
    fitted.lines.forEach((line, i) => g.fillText(line, LEFT, fitted.top + i * LINE));
  } else {
    const size = said.dots ? DOTS : ICON;
    const middle = height * (said.thought ? 0.46 : 0.43);
    drawIcon(g, said.dots ? "dots" : said.icon ?? "chat", width / 2 - size / 2, middle - size / 2, size, said.dots ? STYLE.outline : colour);
  }
  return { texture: textureOf(canvas), width, height, fitted: !!fitted };
}
