// A game above its host (plan/35-world.md): its picture, with its title and how many are at its table along the
// bottom. Drawn on a canvas once for each thing it says, and given to whoever draws what floats above heads.
import * as THREE from "three";
import type { Share } from "@egg/schema/world";
import { STYLE, accent } from "./config.ts";
import { FONT, canvasOf, drawIcon, roundRect, paperTexture } from "./draw.ts";
import { list, onChange } from "./shares.ts";

const WIDTH = 768;
type Face = { texture: THREE.CanvasTexture; said: string };
const faces = new Map<string, Face>();
let watching = false;

function paint(share: Share, image: CanvasImageSource | null, from: { width: number; height: number } | null, aspect: number): THREE.CanvasTexture {
  const height = Math.round(WIDTH / aspect);
  const { g } = canvasOf(WIDTH, height);
  const colour = accent(share.thing?.id ?? share.id);
  return paperTexture(g, (paper) => {
    g.save();
    roundRect(g, 0, 0, WIDTH, height, 34);
    g.clip();
    if (image && from) {
      // The picture fills the card, cut from its top as it is everywhere else.
      const scale = Math.max(WIDTH / from.width, height / from.height);
      g.drawImage(image, (WIDTH - from.width * scale) / 2, 0, from.width * scale, from.height * scale);
    } else {
      const wash = g.createLinearGradient(0, 0, WIDTH, height);
      wash.addColorStop(0, paper.surface);
      wash.addColorStop(1, colour);
      g.fillStyle = wash;
      g.fillRect(0, 0, WIDTH, height);
      drawIcon(g, "game", WIDTH / 2 - 90, height * 0.4 - 90, 180, STYLE.white);
    }
    // The strip along the bottom: the title, and the people at the table.
    const strip = Math.round(Math.min(height * 0.3, 116));
    g.fillStyle = paper.surface;
    g.fillRect(0, height - strip, WIDTH, strip);
    g.fillStyle = colour;
    g.fillRect(0, height - strip, WIDTH, 6);
    const count = String(share.seated ?? 0);
    g.font = `700 ${Math.round(strip * 0.4)}px ${FONT}`;
    const pill = g.measureText(count).width + strip * 0.95;
    g.textBaseline = "middle";
    g.fillStyle = paper.ink;
    g.font = `800 ${Math.round(strip * 0.42)}px ${FONT}`;
    const room = WIDTH - 34 * 2 - pill - 16;
    let title = share.thing?.title ?? share.title;
    while (title.length > 3 && g.measureText(title).width > room) title = `${title.slice(0, -2).trimEnd()}…`;
    g.fillText(title, 34, height - strip / 2 + 4);
    const left = WIDTH - 34 - pill;
    g.fillStyle = colour;
    roundRect(g, left, height - strip + strip * 0.2, pill, strip * 0.6 + 4, strip * 0.32);
    g.globalAlpha = 0.22;
    g.fill();
    g.globalAlpha = 1;
    drawIcon(g, "together", left + strip * 0.16, height - strip / 2 - strip * 0.2 + 4, strip * 0.42, paper.ink);
    g.fillStyle = paper.ink;
    g.font = `700 ${Math.round(strip * 0.4)}px ${FONT}`;
    g.fillText(count, left + strip * 0.68, height - strip / 2 + 5);
    g.restore();
  });
}

/**
 * What a game shows above its host: `still` is its picture when it has been read, `aspect` the shape of the screen
 * it is drawn on. The same texture comes back until its title, its count or its picture changes.
 */
export function tableFace(share: Share, still: THREE.Texture | null, aspect: number): THREE.Texture {
  if (!watching) {
    watching = true;
    // A share that ended takes its card with it.
    onChange(() => {
      const now = new Set(list().map((s) => s.id));
      for (const [id, face] of faces) if (!now.has(id)) { face.texture.dispose(); faces.delete(id); }
    });
  }
  const shape = Math.max(0.6, Math.min(2.4, Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9));
  const image = (still?.image ?? null) as (CanvasImageSource & { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number }) | null;
  const said = `${share.thing?.title ?? share.title}|${share.seated ?? 0}|${still?.uuid ?? ""}|${shape.toFixed(3)}`;
  const was = faces.get(share.id);
  if (was?.said === said) return was.texture;
  was?.texture.dispose();
  const from = image ? { width: Number(image.naturalWidth ?? image.width) || 1, height: Number(image.naturalHeight ?? image.height) || 1 } : null;
  const texture = paint(share, image, from, shape);
  faces.set(share.id, { texture, said });
  return texture;
}
