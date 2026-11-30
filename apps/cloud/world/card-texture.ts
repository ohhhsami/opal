// The faces drawn on a canvas for what stands in the world: a pillar's name plate, and a thing's card, which is
// its picture over its title. A picture is fetched once for each address and drawn in when it arrives.
import type * as THREE from "three";
import type { WorldThing } from "@egg/schema/world";
import { thumbUrl } from "./api.ts";
import { STYLE } from "./config.ts";
import { FONT, canvasOf, drawIcon, loadImage, textureOf, wrap } from "./draw.ts";
import type { IconName } from "./icon-paths.ts";

/** A card's canvas is this wide. Its height follows from its tier. */
export const CARD_WIDTH = 700;
const PICTURE = { x: 14, y: 22, width: 672, height: 420 } as const;
const TITLE_TOP = PICTURE.y + PICTURE.height + 18;
const BOTTOM = 28;
const KEPT = 200;

export type Tier = WorldThing["tier"];
const titleOf = (tier: Tier): { size: number; line: number; lines: number } => (tier === "hero" ? { size: 46, line: 48, lines: 3 } : { size: 42, line: 44, lines: 2 });
/** How tall a card's canvas is, in pixels. */
export const cardPixels = (tier: Tier): number => { const t = titleOf(tier); return TITLE_TOP + t.line * t.lines + BOTTOM; };

/** The white plate every card is: a thick edge, a bar along the top and a small tab in the corner, in colour. */
function plate(g: CanvasRenderingContext2D, width: number, height: number, accent: string, border: string): void {
  g.clearRect(0, 0, width, height);
  g.fillStyle = "rgba(255, 255, 255, 0.98)";
  g.fillRect(0, 0, width, height);
  g.fillStyle = "rgba(255, 255, 255, 0.78)";
  g.fillRect(14, 14, width - 28, height - 28);
  g.strokeStyle = "rgba(51, 64, 122, 0.12)";
  g.lineWidth = 2;
  g.strokeRect(13, 13, width - 26, height - 26);
  g.lineWidth = 8;
  g.strokeStyle = border;
  g.strokeRect(4, 4, width - 8, height - 8);
  g.fillStyle = accent;
  g.fillRect(0, 0, width, 12);
  g.fillRect(width - 84, height - 22, 56, 10);
}

/** A pillar's name plate: its title and how many topics stand round it. */
export function plateTexture(title: string, under: string, accent: string): THREE.CanvasTexture {
  const { canvas, g } = canvasOf(660, 190);
  plate(g, 660, 190, accent, accent);
  g.textBaseline = "top";
  g.fillStyle = STYLE.ink;
  g.font = `800 44px ${FONT}`;
  g.fillText(wrap(g, title, 600, 1)[0] ?? "", 30, 34);
  g.fillStyle = STYLE.muted;
  g.font = `600 28px ${FONT}`;
  g.fillText(wrap(g, under, 600, 1)[0] ?? "", 30, 34 + 46 + 16);
  return textureOf(canvas);
}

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

export const kindIcon = (thing: Pick<WorldThing, "kind" | "together">): IconName => (thing.kind === "document" ? "document" : thing.together ? "together" : "site");

/** Where the picture goes, before it has come or when there is none: a wash of the card's colour and what kind of thing it is. */
function wash(g: CanvasRenderingContext2D, accent: string, icon: IconName): void {
  const { x, y, width, height } = PICTURE;
  g.fillStyle = STYLE.white;
  g.fillRect(x, y, width, height);
  const fall = g.createLinearGradient(x, y, x + width, y + height);
  fall.addColorStop(0, `${accent}e0`);
  fall.addColorStop(1, `${accent}8c`);
  g.fillStyle = fall;
  g.fillRect(x, y, width, height);
  const size = 200;
  drawIcon(g, icon, x + (width - size) / 2, y + (height - size) / 2, size, STYLE.white);
}

/** The picture, filling its place and cut to it. */
function fill(g: CanvasRenderingContext2D, image: HTMLImageElement): void {
  const { x, y, width, height } = PICTURE;
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const w = width / scale;
  const h = height / scale;
  g.drawImage(image, (image.naturalWidth - w) / 2, (image.naturalHeight - h) / 2, w, h, x, y, width, height);
  g.strokeStyle = "rgba(51, 64, 122, 0.12)";
  g.lineWidth = 2;
  g.strokeRect(x + 1, y + 1, width - 2, height - 2);
}

/** A thing's card. The picture is drawn in when it arrives, unless the card was let go of by then. */
export function cardTexture(thing: WorldThing, tier: Tier, accent: string, border: string): THREE.CanvasTexture {
  const height = cardPixels(tier);
  const { canvas, g } = canvasOf(CARD_WIDTH, height);
  plate(g, CARD_WIDTH, height, accent, border);
  wash(g, accent, kindIcon(thing));
  const title = titleOf(tier);
  g.textBaseline = "top";
  g.fillStyle = STYLE.ink;
  g.font = `800 ${title.size}px ${FONT}`;
  wrap(g, thing.title || "Untitled", CARD_WIDTH - 60, title.lines).forEach((line, i) => g.fillText(line, 30, TITLE_TOP + i * title.line));

  const texture = textureOf(canvas);
  const url = thumbUrl(thing.id, thing.thumb);
  if (url) {
    let gone = false;
    texture.addEventListener("dispose", () => { gone = true; });
    void picture(url).then((image) => {
      if (!image || gone || !image.naturalWidth) return;
      fill(g, image);
      texture.needsUpdate = true;
    });
  }
  return texture;
}
