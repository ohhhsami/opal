import { CanvasTexture, LinearFilter, SRGBColorSpace } from "three/webgpu";
import { BOARD_PAD, BOARD_ROWS } from "../../engine/constants.ts";
import type { BoardRow } from "../../types.ts";

export type BoardLook = { rows: BoardRow[]; hover: number; dark: boolean; accent: string; font: string };

/** How many lines of `count` the board shows: all of them, or one fewer with the rest as a number. */
export const shownRows = (count: number): number => (count > BOARD_ROWS ? BOARD_ROWS - 1 : count);

/** The line of the board at a height on its face, 0 at the top to 1 at the bottom, or -1. */
export function rowAt(fromTop: number, count: number): number {
  const i = Math.floor(((fromTop - BOARD_PAD) / (1 - 2 * BOARD_PAD)) * BOARD_ROWS);
  return i >= 0 && i < shownRows(count) ? i : -1;
}

function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text.length;
  while (cut > 1 && ctx.measureText(`${text.slice(0, cut).trimEnd()}…`).width > width) cut--;
  return `${text.slice(0, cut).trimEnd()}…`;
}

/**
 * The face of the whiteboard: a to-do list, drawn at one texture pixel per screen pixel so it reads as sharp as
 * a page. A box per line, filled for what is being done now. Labels and times only.
 */
export function makeBoardTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2;
  let texture = new CanvasTexture(canvas);
  const dress = (t: CanvasTexture) => {
    t.colorSpace = SRGBColorSpace;
    t.generateMipmaps = false;
    t.minFilter = t.magFilter = LinearFilter;
    return t;
  };
  dress(texture);

  return {
    get texture() {
      return texture;
    },
    /** Draws the list at `w` by `h` pixels. Returns true when the texture had to be made anew for a new size. */
    draw(w: number, h: number, look: BoardLook): boolean {
      const fresh = canvas.width !== w || canvas.height !== h;
      if (fresh) {
        canvas.width = w;
        canvas.height = h;
        texture.dispose();
        texture = dress(new CanvasTexture(canvas));
      }
      const ctx = canvas.getContext("2d")!;
      const ink = look.dark ? "#f4f2ff" : "#231d3d";
      const soft = `color-mix(in srgb, ${look.accent} 45%, ${ink})`;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = look.dark ? "#211d3a" : "#ffffff";
      ctx.beginPath();
      ctx.roundRect(0, 0, w, h, h * 0.075);
      ctx.fill();

      const pad = h * BOARD_PAD;
      const line = (h - 2 * pad) / BOARD_ROWS;
      const box = line * 0.4;
      const shown = shownRows(look.rows.length);
      ctx.textBaseline = "middle";
      for (let i = 0; i < shown; i++) {
        const row = look.rows[i]!;
        const y = pad + (i + 0.5) * line;
        if (i === look.hover) {
          ctx.fillStyle = `color-mix(in srgb, ${look.accent} 13%, transparent)`;
          ctx.beginPath();
          ctx.roundRect(pad * 0.45, y - line * 0.45, w - pad * 0.9, line * 0.9, line * 0.28);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.roundRect(pad, y - box / 2, box, box, box * 0.3);
        if (row.now) {
          ctx.fillStyle = look.accent;
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(pad + box / 2, y, box * 0.17, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.lineWidth = Math.max(1.5, box * 0.11);
          ctx.strokeStyle = soft;
          ctx.stroke();
        }
        let right = w - pad;
        if (row.when) {
          ctx.font = `500 ${(line * 0.33).toFixed(1)}px ${look.font}`;
          ctx.fillStyle = soft;
          ctx.textAlign = "right";
          ctx.fillText(row.when, right, y + 1);
          right -= ctx.measureText(row.when).width + line * 0.3;
        }
        const left = pad + box + line * 0.3;
        ctx.font = `${row.now ? 600 : 500} ${(line * 0.4).toFixed(1)}px ${look.font}`;
        ctx.fillStyle = ink;
        ctx.textAlign = "left";
        ctx.fillText(fit(ctx, row.text, right - left), left, y + 1);
      }
      if (look.rows.length > shown) {
        ctx.font = `500 ${(line * 0.36).toFixed(1)}px ${look.font}`;
        ctx.fillStyle = soft;
        ctx.textAlign = "left";
        ctx.fillText(`+${look.rows.length - shown}`, pad, pad + (shown + 0.5) * line);
      }
      texture.needsUpdate = true;
      return fresh;
    },
    dispose: () => texture.dispose(),
  };
}
