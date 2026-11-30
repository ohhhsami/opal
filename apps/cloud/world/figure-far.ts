// A person from far off: one flat drawing of the same figure, standing, in its own colours.
import type * as THREE from "three";
import { STYLE } from "./config.ts";
import { canvasOf, roundRect, textureOf } from "./draw.ts";

/** The drawing's size in the world at scale 1, and how high its middle hangs above the feet. */
export const FAR_PICTURE = { width: 8, height: 14, y: 7 } as const;

const W = 256, H = 448, UNIT = 32;
const px = (y: number): number => H - y * UNIT;

export function farPicture(primary: string, tertiary: string, outline: string): THREE.CanvasTexture {
  const { canvas, g } = canvasOf(W, H);
  const mid = W / 2;
  g.fillStyle = `${primary}26`;
  g.beginPath();
  g.ellipse(mid, H * 0.54, W * 0.34, H * 0.42, 0, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = "rgba(255, 255, 255, 0.95)";
  g.strokeStyle = outline;
  g.lineWidth = W * 0.022;
  g.lineJoin = "round";
  const body = (x: number, y: number, w: number, h: number, r: number): void => { roundRect(g, x, y, w, h, r); g.fill(); g.stroke(); };
  // Legs, then the arms a little out from the shoulders, then the body over both.
  for (const side of [-1, 1]) body(mid + side * 18 - 16, px(4.7), 32, 144, 16);
  for (const side of [-1, 1]) {
    g.save();
    g.translate(mid + side * 47, px(8.5));
    g.rotate(-side * 0.22);
    body(-13, -10, 26, 116, 13);
    g.restore();
  }
  body(mid - 36, px(9.27), 72, 152, 34);

  g.strokeStyle = `${primary}cc`;
  g.lineWidth = 7;
  g.beginPath();
  g.ellipse(mid, px(5.5), 93, 14, 0, 0, Math.PI * 2);
  g.stroke();

  g.strokeStyle = outline;
  g.lineWidth = W * 0.022;
  g.beginPath();
  g.arc(mid, px(10.65), 42, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = primary;
  g.beginPath();
  g.arc(mid, px(10.65), 44, Math.PI * 1.06, Math.PI * 1.94);
  g.closePath();
  g.fill();
  g.fillStyle = STYLE.ink;
  g.beginPath();
  g.arc(mid - 15, px(10.55), 5, 0, Math.PI * 2);
  g.arc(mid + 15, px(10.55), 5, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = `${tertiary}cc`;
  g.beginPath();
  g.arc(mid, px(13.1), 13, 0, Math.PI * 2);
  g.fill();
  return textureOf(canvas);
}
