// While a thing is read, the rest of the screen frosts a little: four pieces laid round the card's place on the
// screen, and a thin frame on it. A soft spotlight, not a curtain: nothing under it stops taking clicks.
import * as THREE from "three";
import { clamp } from "./config.ts";
import type { Ctx, Services } from "./ctx.ts";

const PAD = { x: 120, y: 84 } as const;
type Rect = { left: number; top: number; right: number; bottom: number };

/** `reading` says which thing is read (or was, while the view eases back) and how far the view has gone in: 0 to 1. */
export function init(ctx: Ctx, reading: () => { id: string | null; mix: number }): void {
  const veil = document.createElement("div");
  veil.className = "focus-veil";
  veil.hidden = true;
  veil.setAttribute("aria-hidden", "true");
  const piece = (kind: "piece" | "frame"): HTMLElement => {
    const el = document.createElement("div");
    el.className = `focus-${kind}`;
    veil.append(el);
    return el;
  };
  const top = piece("piece"), left = piece("piece"), right = piece("piece"), bottom = piece("piece"), frame = piece("frame");
  // First in the layer, so every panel lies over it.
  ctx.ui.prepend(veil);

  const across = new THREE.Vector3(), upward = new THREE.Vector3(), corner = new THREE.Vector3(), eye = new THREE.Vector3();

  /** Where the card is on the screen, with room round it. Null when it is not in view. */
  const rectOf = (id: string, width: number, height: number): Rect | null => {
    const card = (ctx.use.land as Services["land"] | undefined)?.card(id);
    if (!card) return null;
    across.set(1, 0, 0).applyQuaternion(ctx.camera.quaternion).multiplyScalar(card.width / 2);
    upward.set(0, 1, 0).applyQuaternion(ctx.camera.quaternion).multiplyScalar(card.height / 2);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      corner.copy(card.at).addScaledVector(across, sx).addScaledVector(upward, sy);
      if (eye.copy(corner).applyMatrix4(ctx.camera.matrixWorldInverse).z > -ctx.camera.near) return null;
      corner.project(ctx.camera);
      if (!Number.isFinite(corner.x) || !Number.isFinite(corner.y)) return null;
      const x = (corner.x * 0.5 + 0.5) * width, y = (-corner.y * 0.5 + 0.5) * height;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    const rect = { left: clamp(minX - PAD.x, 0, width), right: clamp(maxX + PAD.x, 0, width), top: clamp(minY - PAD.y, 0, height), bottom: clamp(maxY + PAD.y, 0, height) };
    return rect.right - rect.left < 12 || rect.bottom - rect.top < 12 ? null : rect;
  };

  const place = (el: HTMLElement, x: number, y: number, w: number, h: number): void => {
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.width = `${Math.max(0, w)}px`;
    el.style.height = `${Math.max(0, h)}px`;
  };

  ctx.frame(() => {
    const { id, mix } = reading();
    const width = ctx.canvas.clientWidth || innerWidth, height = ctx.canvas.clientHeight || innerHeight;
    const rect = id && mix > 0.02 ? rectOf(id, width, height) : null;
    if (!rect) { veil.hidden = true; return; }
    veil.hidden = false;
    // The frost is set on each piece and not on the whole veil: a see-through parent would leave them nothing to blur.
    const frost = clamp(mix, 0, 1) * 0.34;
    veil.style.setProperty("--frost", String(frost));
    frame.style.opacity = String((0.06 + mix * 0.08) * frost);
    place(top, 0, 0, width, rect.top);
    place(left, 0, rect.top, rect.left, rect.bottom - rect.top);
    place(right, rect.right, rect.top, width - rect.right, rect.bottom - rect.top);
    place(bottom, 0, rect.bottom, width, height - rect.bottom);
    place(frame, rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top);
  });
}
