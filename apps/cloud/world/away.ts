// What stands over the world all the time moves off the screen when the pointer is not near it (plan/35-world.md,
// Out of the way): the panel, the dock, Build's belt, and Opal's Posts button, which is outside this page. Each goes
// 3 s after the pointer leaves its place, and at once while the person moves. It stays while the pointer is on it,
// while a field in it has the keys, or while something it opened is open. The pointer coming near its place brings it
// back. Only with a mouse: on touch everything stays. Pop-ups, cards and what was clicked are not among these.
import { inEgg, tellEgg } from "./api.ts";
import type { Ctx } from "./ctx.ts";

const AFTER_MS = 3000;
/** How far round a piece's place, in pixels, the pointer counts as near. */
const NEAR = 56;

type Box = { left: number; top: number; right: number; bottom: number };
type Piece = {
  /** Where the piece stands when it is shown, in the window's pixels. Null while it is not there. */
  zone(): Box | null;
  /** Something that keeps it whatever the pointer does. */
  held(): boolean;
  set(away: boolean, moving: boolean): void;
  away: boolean;
  near: number;
};
const pieces = new Set<Piece>();

/** Where an element stands by layout, before any translate: what it is moved by does not move its place. */
export function placeOf(el: HTMLElement): Box | null {
  if (!el.offsetWidth && !el.offsetHeight) return null;
  let left = 0, top = 0;
  for (let at: HTMLElement | null = el; at; at = at.offsetParent as HTMLElement | null) {
    left += at.offsetLeft;
    top += at.offsetTop;
  }
  return { left, top, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
}

const typing = (el: Element | null): boolean => el instanceof Element && el.matches('input:not([type=button], [type=submit], [type=checkbox], [type=radio], [type=range]), textarea, select, [contenteditable]:not([contenteditable="false"])');

/**
 * An element that moves away. `zone` is where it counts as being, if not the element's own place (Build's belt is a
 * wide strip that holds two bars). `held` keeps it too: a window it opened, standing elsewhere.
 */
export function goesAway(el: HTMLElement, opts: { zone?: () => Box | null; held?: () => boolean } = {}): void {
  el.dataset.goesAway = "";
  pieces.add({
    zone: opts.zone ?? (() => (el.hidden ? null : placeOf(el))),
    held: () => {
      const active = document.activeElement;
      return (!!active && el.contains(active) && (typing(active) || active.matches(":focus-visible")))
        || el.querySelector('[aria-expanded="true"]') !== null
        || (opts.held?.() ?? false);
    },
    set: (away) => el.toggleAttribute("data-away", away),
    away: false,
    near: performance.now(),
  });
}

export function init(ctx: Ctx): void {
  const mouse = matchMedia("(hover: hover) and (pointer: fine)");
  let pointer: { x: number; y: number } | null = null;
  addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") pointer = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });
  document.documentElement.addEventListener("pointerleave", () => { pointer = null; });
  addEventListener("blur", () => { pointer = null; });

  // Opal's Posts button lies over this page's bottom left. Opal says where; this page says when it goes.
  if (inEgg) {
    let posts: Box | null = null;
    addEventListener("message", (e) => {
      const m = e.data as { type?: string; at?: { x: number; y: number; width: number; height: number } | null } | null;
      if (e.source !== parent || m?.type !== "egg:posts-at") return;
      const at = m.at;
      posts = at && [at.x, at.y, at.width, at.height].every(Number.isFinite) ? { left: at.x, top: at.y, right: at.x + at.width, bottom: at.y + at.height } : null;
    });
    pieces.add({ zone: () => posts, held: () => false, set: (away, moving) => tellEgg({ type: "egg:posts-away", away, moving }), away: false, near: performance.now() });
  }

  const inside = (box: Box, margin: number): boolean => !!pointer
    && pointer.x >= box.left - margin && pointer.x <= box.right + margin && pointer.y >= box.top - margin && pointer.y <= box.bottom + margin;
  // A tab opened for the person (a chat thread from someone's card) brings everything back for a while.
  ctx.on("tab", () => { for (const piece of pieces) piece.near = performance.now(); });

  ctx.frame(() => {
    const now = performance.now();
    const moving = ctx.me.moving;
    for (const piece of pieces) {
      const zone = piece.zone();
      let away = false;
      if (!mouse.matches || !zone) piece.near = now;
      else if (piece.held() || inside(zone, 0)) piece.near = now;
      else if (moving) away = true;
      else if (inside(zone, NEAR)) piece.near = now;
      else away = now - piece.near >= AFTER_MS;
      if (away === piece.away) continue;
      piece.away = away;
      piece.set(away, moving);
    }
  });
}
