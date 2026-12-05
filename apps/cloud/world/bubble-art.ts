// The picture on a bubble: tinted paper with a short pointer, or a thought, holding words, one
// large icon or three dots.
// Words get a picture fitted to them, so a short message is a small bubble.
import type * as THREE from "three";
import { clamp } from "./config.ts";
import { FONT, canvasOf, drawIcon, paperTexture, wrap } from "./draw.ts";
import type { IconName } from "./icon-paths.ts";

export type Said = { text?: string; icon?: IconName; dots?: boolean; thought?: boolean; label?: string; full?: boolean };
/** The largest picture words may take, in pixels, and how many lines. */
export type Room = { width: number; height: number; lines?: number };
/** `fitted` is true when the picture was sized to its words: the bubble in the world is then sized to the picture. */
export type Art = { texture: THREE.CanvasTexture; width: number; height: number; fitted: boolean };

export const ICON_ROOM = { width: 216, height: 202 };
const WORDS = `600 36px ${FONT}`;
const LABEL = `700 30px ${FONT}`;
const LINE = 44;
const LEFT = 46;
const SIDES = LEFT * 2;

const LEAST = { width: 152, height: 126 };
const ICON = 92;
const DOTS = 90;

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
  const top = label ? 76 : 36;
  const bottom = 56;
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
    width = clamp(Math.ceil(longest + SIDES), Math.min(LEAST.width, room.width), room.width);
  }
  const height = clamp(Math.ceil(top + lines.length * LINE + bottom), Math.min(LEAST.height, room.height), room.height);
  return { width, height, lines, top };
}

/** The speaker's colour tints the paper, edge, icon and label. */
export function bubbleArt(said: Said, colour: string, room: Room): Art {
  const text = said.thought ? "" : (said.text ?? "").replace(/\s+/g, " ").trim();
  const label = (said.label ?? "").trim();
  const fitted = text ? fit(text, label, room) : null;
  const width = fitted?.width ?? ICON_ROOM.width;
  const height = fitted?.height ?? ICON_ROOM.height;
  const { g } = canvasOf(width, height);
  const bodyBottom = height - 37;
  const middle = (16 + bodyBottom) / 2;
  const cx = width / 2;
  const texture = paperTexture(g, (paper) => {
    g.save();
    g.shadowColor = "#10112238";
    g.shadowBlur = 10;
    g.shadowOffsetY = 5;
    if (said.thought) {
      g.fillStyle = colour;
      for (const [x, y, radius] of [[0.33, 0.76, 0.04], [0.25, 0.87, 0.026]] as const) {
        g.beginPath();
        g.arc(width * x, height * y, width * radius, 0, Math.PI * 2);
        g.fill();
      }
      g.beginPath();
      g.arc(cx, middle, width * 0.32, 0, Math.PI * 2);
    } else {
      // One continuous silhouette keeps the short pointer joined to the card at every size.
      const left = 15, right = width - left, top = 16;
      const radius = Math.min(fitted ? 30 : 49, (bodyBottom - top) / 2);
      g.beginPath();
      g.moveTo(left + radius, top);
      g.arcTo(right, top, right, bodyBottom, radius);
      g.arcTo(right, bodyBottom, cx, bodyBottom, radius);
      g.lineTo(cx + 18, bodyBottom);
      g.bezierCurveTo(cx + 10, bodyBottom, cx + 4, bodyBottom + 16, cx, bodyBottom + 16);
      g.bezierCurveTo(cx - 4, bodyBottom + 16, cx - 10, bodyBottom, cx - 18, bodyBottom);
      g.arcTo(left, bodyBottom, left, top, radius);
      g.arcTo(left, top, right, top, radius);
      g.closePath();
    }
    g.fillStyle = paper.surface;
    g.fill();
    g.restore();
    const wash = g.createLinearGradient(0, 16, 0, bodyBottom);
    wash.addColorStop(0, colour + "20");
    wash.addColorStop(1, colour + "06");
    g.fillStyle = wash;
    g.fill();
    g.strokeStyle = colour + "80";
    g.lineWidth = 2.5;
    g.stroke();

    if (fitted) {
      g.textAlign = "left";
      g.textBaseline = "top";
      if (label) {
        g.font = LABEL;
        g.fillStyle = colour;
        g.fillText(label, LEFT, 34);
      }
      g.font = WORDS;
      g.fillStyle = paper.ink;
      const center = !label && fitted.lines.length === 1;
      g.textAlign = center ? "center" : "left";
      fitted.lines.forEach((line, i) => g.fillText(line, center ? cx : LEFT, fitted.top + i * LINE));
    } else {
      const size = said.dots ? DOTS : ICON;
      const iconY = middle - (said.full ? 18 : 0);
      drawIcon(g, said.dots ? "dots" : said.icon ?? "chat", width / 2 - size / 2, iconY - size / 2, size, colour);
      if (said.full) {
        g.font = `700 26px ${FONT}`;
        g.fillStyle = paper.ink;
        g.textAlign = "center";
        g.fillText("FULL", cx, bodyBottom - 10);
      }
    }
  });
  return { texture, width, height, fitted: !!fitted };
}
