// The picture on a bubble: a soft white pill with a tail in the speaker's colour, or a thought, holding words, one
// large icon or three dots.
// Words get a picture fitted to them, so a short message is a small bubble.
import type * as THREE from "three";
import { clamp } from "./config.ts";
import { FONT, canvasOf, drawIcon, roundRect, paperTexture, wrap } from "./draw.ts";
import type { IconName } from "./icon-paths.ts";

export type Said = { text?: string; icon?: IconName; dots?: boolean; thought?: boolean; label?: string };
/** The largest picture words may take, in pixels, and how many lines. */
export type Room = { width: number; height: number; lines?: number };
/** `fitted` is true when the picture was sized to its words: the bubble in the world is then sized to the picture. */
export type Art = { texture: THREE.CanvasTexture; width: number; height: number; fitted: boolean };

const SMALL = { width: 384, height: 280 };
const WORDS = `600 36px ${FONT}`;
const LABEL = `700 30px ${FONT}`;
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

/** Draws a bubble. `colour` is the speaker's: the tail, the icon and the label take it. Nothing is outlined. */
export function bubbleArt(said: Said, colour: string, room: Room): Art {
  const text = said.thought ? "" : (said.text ?? "").replace(/\s+/g, " ").trim();
  const label = (said.label ?? "").trim();
  const fitted = text ? fit(text, label, room) : null;
  const width = fitted?.width ?? SMALL.width;
  const height = fitted?.height ?? SMALL.height;
  const { g } = canvasOf(width, height);
  const x = 42, y = 26, w = width - 84, h = height - 90;

  const texture = paperTexture(g, (paper) => {
    g.save();
    g.shadowColor = `${colour}47`;
    g.shadowBlur = 22;
    g.shadowOffsetY = 10;
    if (said.thought) {
      // A thought: a round white cloud, and two small beads of the thinker's colour leading down to them.
      g.fillStyle = colour;
      for (const [cx, cy, radius] of [[0.3, 0.76, 0.04], [0.22, 0.88, 0.026]] as const) {
        g.beginPath();
        g.arc(width * cx, height * cy, width * radius, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = paper.surface;
      g.beginPath();
      g.arc(width * 0.5, height * 0.45, width * 0.28, 0, Math.PI * 2);
      g.fill();
    } else {
      // Speech: the tail first, in colour, a soft drop under the pill's lower left; then the white pill over its root.
      g.fillStyle = colour;
      g.beginPath();
      g.moveTo(width * 0.3, y + h - 22);
      g.quadraticCurveTo(width * 0.34, height - 40, width * 0.4, height - 30);
      g.quadraticCurveTo(width * 0.455, height - 46, width * 0.5, y + h - 22);
      g.closePath();
      g.fill();
      g.fillStyle = paper.surface;
      roundRect(g, x, y, w, h, Math.min(58, h / 2));
      g.fill();
    }
    g.restore();

    if (fitted) {
      g.textAlign = "left";
      g.textBaseline = "top";
      if (label) {
        g.font = LABEL;
        g.fillStyle = colour;
        g.fillText(label, LEFT, 52);
      }
      g.font = WORDS;
      g.fillStyle = paper.ink;
      fitted.lines.forEach((line, i) => g.fillText(line, LEFT, fitted.top + i * LINE));
    } else {
      const size = said.dots ? DOTS : ICON;
      const middle = height * (said.thought ? 0.46 : 0.43);
      drawIcon(g, said.dots ? "dots" : said.icon ?? "chat", width / 2 - size / 2, middle - size / 2, size, colour);
    }
  });
  return { texture, width, height, fitted: !!fitted };
}
