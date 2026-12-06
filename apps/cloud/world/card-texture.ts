// The face drawn on a canvas for a thing's card: its picture over its title, on a white sheet with round corners. A picture is fetched once for each address and drawn in when it arrives.
import type * as THREE from "three";
import type { WorldThing } from "@egg/schema/world";
import { thumbUrl } from "./api.ts";
import { STYLE } from "./config.ts";
import { FONT, canvasOf, drawIcon, loadImage, paperTexture, roundRect, textureOf, wrap } from "./draw.ts";
import type { IconName } from "./icon-paths.ts";

/** A card's canvas is this wide. Its height follows from its tier. */
export const CARD_WIDTH = 700;
/** How round a card's corners are, on its canvas: the panel's 24 px at the size a card is read at. */
export const CARD_CORNER = 40;
const PAD = 22;
const PICTURE = { x: PAD, y: PAD, width: CARD_WIDTH - PAD * 2, height: 410, corner: CARD_CORNER - PAD * 0.55 } as const;
const TITLE_TOP = PICTURE.y + PICTURE.height + 26;
const BOTTOM = 30;
const KEPT = 200;

export type Tier = WorldThing["tier"];
const titleOf = (tier: Tier): { size: number; line: number; lines: number } => (tier === "hero" ? { size: 46, line: 52, lines: 2 } : { size: 42, line: 48, lines: 2 });
/** How tall a card's canvas is, in pixels. */
export const cardPixels = (tier: Tier): number => { const t = titleOf(tier); return TITLE_TOP + t.line * t.lines + BOTTOM; };

const pictures = new Map<string, Promise<HTMLImageElement | null>>();
/** A picture by its address, asked for once. One that could not be had is asked for again next time. */
function picture(url: string): Promise<HTMLImageElement | null> {
  let asked = pictures.get(url);
  if (asked) return asked;
  if (pictures.size >= KEPT) pictures.delete(pictures.keys().next().value!);
  asked = loadImage(url);
  pictures.set(url, asked);
  void asked.then((image) => { if (!image) pictures.delete(url); });
  return asked;
}

export const kindIcon = (thing: Pick<WorldThing, "kind" | "together">): IconName => (thing.kind === "post" ? "chat" : thing.kind === "document" ? "document" : thing.together ? "together" : "site");

/** Where the picture goes, before it has come or when there is none: a wash of the card's colour and what kind of thing it is. */
function wash(g: CanvasRenderingContext2D, accent: string, icon: IconName): void {
  const { x, y, width, height, corner } = PICTURE;
  const fall = g.createLinearGradient(x, y, x + width, y + height);
  fall.addColorStop(0, `${accent}d9`);
  fall.addColorStop(1, `${accent}80`);
  g.fillStyle = STYLE.white;
  roundRect(g, x, y, width, height, corner);
  g.fill();
  g.fillStyle = fall;
  g.fill();
  const size = 180;
  drawIcon(g, icon, x + (width - size) / 2, y + (height - size) / 2, size, STYLE.white);
}

/** The picture, filling its place and cut to its rounded corners. */
function fill(g: CanvasRenderingContext2D, image: HTMLImageElement): void {
  const { x, y, width, height, corner } = PICTURE;
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const w = width / scale;
  const h = height / scale;
  g.save();
  roundRect(g, x, y, width, height, corner);
  g.clip();
  g.drawImage(image, (image.naturalWidth - w) / 2, (image.naturalHeight - h) / 2, w, h, x, y, width, height);
  g.restore();
}

/**
 * A thing's card: a white sheet with round corners and no outline, its picture, and its title in ink. The picture
 * is drawn in when it arrives, unless the card was let go of by then.
 */
export function cardTexture(thing: WorldThing, tier: Tier, accent: string): THREE.CanvasTexture {
  const height = cardPixels(tier);
  const { g } = canvasOf(CARD_WIDTH, height);
  let loaded: HTMLImageElement | null = null;
  const texture = paperTexture(g, (paper) => {
    g.fillStyle = paper.surface;
    roundRect(g, 0, 0, CARD_WIDTH, height, CARD_CORNER);
    g.fill();
    wash(g, accent, kindIcon(thing));
    const title = titleOf(tier);
    g.textBaseline = "top";
    g.fillStyle = paper.ink;
    g.font = `700 ${title.size}px ${FONT}`;
    wrap(g, thing.title || "Untitled", CARD_WIDTH - PAD * 2 - 16, title.lines).forEach((line, i) => g.fillText(line, PAD + 8, TITLE_TOP + i * title.line));
    if (loaded) fill(g, loaded);
  });
  const url = thumbUrl(thing.id, thing.thumb);
  if (url) {
    let gone = false;
    texture.addEventListener("dispose", () => { gone = true; });
    void picture(url).then((image) => {
      if (!image || gone || !image.naturalWidth) return;
      loaded = image;
      fill(g, image);
      texture.needsUpdate = true;
    });
  }
  return texture;
}

const shades = new Map<string, THREE.CanvasTexture>();
/** The soft shadow a card throws behind itself, in its own colour: a blurred rounded sheet on a clear ground. */
export function shadeTexture(colour: string): THREE.CanvasTexture {
  let texture = shades.get(colour);
  if (texture) return texture;
  const { canvas, g } = canvasOf(256, 256);
  g.shadowColor = `${colour}8c`;
  g.shadowBlur = 34;
  g.shadowOffsetY = 600;
  g.fillStyle = "#ffffff";
  // The sheet itself is drawn off the canvas: only its shadow lands on it.
  roundRect(g, 44, 44 - 600, 168, 168, 26);
  g.fill();
  texture = textureOf(canvas);
  shades.set(colour, texture);
  return texture;
}
