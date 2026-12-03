// A framework-free overlay: the highlight on the lit stop, its name chip, and the camera indicator.
// Labels and data only (E16).
import type { HandsStatus } from "../types.ts";

type Named = { label: string; ref: string; element: Element; addressed?: boolean };

export type HandsOverlay = {
  pointer(p: { x: number; y: number; visible: boolean }): void;
  /** The highlight: the stop lit right now. */
  attach(t: Named | null): void;
  /** Chip: the target the hatchling will hear. */
  target(t: Named | null): void;
  /** The highlight leans the way the fist is going, so the next step is felt before it lands. */
  lean(x: number, y: number): void;
  /** The highlight fills as a hold nears a press. */
  holding(share: number): void;
  /** While something is dragged the highlight sticks to it, with no glide. */
  grab(on: boolean): void;
  /** Measures the lit stop again, once the page has drawn. For a stop the app has just moved. */
  refresh(): void;
  camera(on: boolean): void;
  /** Spread into `startHands({ ...overlay.handlers })`. */
  handlers: {
    onPointer(p: { x: number; y: number; visible: boolean }): void;
    onAttach(t: Named | null): void;
    onTarget(t: Named | null): void;
    onLean(x: number, y: number): void;
    onHolding(share: number): void;
    onGrab(): void;
    onPan(): void;
    onRelease(): void;
    onStatus(s: HandsStatus, detail?: string): void;
  };
  destroy(): void;
};

const ACCENT = "var(--egg-accent, #ff5a36)";
const INK = "var(--egg-ink, #16161a)";
const SURFACE = "var(--egg-surface, #ffffff)";
const tint = (share: number) => `color-mix(in srgb, ${ACCENT} ${share}%, transparent)`;
const GLIDE = "160ms cubic-bezier(0.2, 0.8, 0.2, 1)";
const GLIDES = `transform ${GLIDE},width ${GLIDE},height ${GLIDE},border-radius ${GLIDE}`;
const PAD = 5;
const LEAN_PX = 7;
const CAMERA_ICON =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">' +
  '<path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h5A1.5 1.5 0 0 1 10 4.5v1.1l3.2-1.9a.5.5 0 0 1 .8.4v7.8a.5.5 0 0 1-.8.4L10 10.4v1.1A1.5 1.5 0 0 1 8.5 13h-5A1.5 1.5 0 0 1 2 11.5z"/></svg>';

function make(doc: Document, parent: Element, css: string): HTMLDivElement {
  const el = doc.createElement("div");
  el.style.cssText = css;
  parent.appendChild(el);
  return el;
}

/** `indicator: false` when the host shows that the camera is on in its own chrome. */
export function createHandsOverlay(parent: Element = document.body, { indicator = true }: { indicator?: boolean } = {}): HandsOverlay {
  const doc = parent.ownerDocument;
  const still = doc.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const layer = make(doc, parent, "position:fixed;inset:0;pointer-events:none;z-index:2147483000;contain:layout style");
  layer.setAttribute("data-egg-hands-overlay", "");
  // The highlight glides from stop to stop. It never follows the hand.
  const ring = make(
    doc,
    layer,
    `position:absolute;left:0;top:0;display:none;box-sizing:border-box;overflow:hidden;border:2.5px solid ${ACCENT};border-radius:12px;background:${tint(9)};` +
      `box-shadow:0 0 0 4px ${tint(20)},0 14px 32px -12px ${tint(60)};` +
      (still ? "" : `transition:${GLIDES}`),
  );
  ring.setAttribute("data-egg-hands-ring", "");
  const fill = make(doc, ring, `position:absolute;inset:0;transform-origin:0 50%;transform:scaleX(0);background:${tint(24)}`);
  const chip = make(
    doc,
    layer,
    `position:absolute;left:0;top:0;display:none;max-width:240px;padding:2px 8px;border-radius:999px;background:${SURFACE};color:${INK};border:1px solid ${ACCENT};font:500 12px/18px system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis`,
  );
  // Only when there is nothing on screen to light.
  const dot = make(
    doc,
    layer,
    `position:absolute;left:-7px;top:-7px;display:none;width:14px;height:14px;border-radius:50%;background:${ACCENT};box-shadow:0 0 0 2px ${SURFACE};will-change:transform`,
  );
  const cam = make(
    doc,
    layer,
    `position:absolute;right:12px;top:12px;display:none;align-items:center;gap:6px;padding:4px 8px;border-radius:999px;background:${SURFACE};color:${INK};border:1px solid ${ACCENT}`,
  );
  cam.setAttribute("role", "status");
  cam.setAttribute("aria-label", "Camera on");
  cam.innerHTML = `<span style="width:8px;height:8px;border-radius:50%;background:${ACCENT}"></span>${CAMERA_ICON}`;

  let attached: Named | null = null;
  let spoken: Named | null = null;
  let at = { x: 0, y: 0, visible: false };
  let lean = { x: 0, y: 0 };
  let corner = 12;
  let fake = false;

  /** Re-measures, so the highlight follows a stop that scrolls or moves. */
  function layout() {
    dot.style.display = at.visible && !attached ? "block" : "none";
    dot.style.transform = `translate(${at.x}px, ${at.y}px)`;
    if (!attached || !attached.element.isConnected) {
      ring.style.display = "none";
      chip.style.display = "none";
      return;
    }
    const r = attached.element.getBoundingClientRect();
    ring.style.display = "block";
    ring.style.width = `${r.width + PAD * 2}px`;
    ring.style.height = `${r.height + PAD * 2}px`;
    ring.style.borderRadius = `${corner}px`;
    ring.style.transform = `translate(${r.left - PAD + lean.x * LEAN_PX}px, ${r.top - PAD + lean.y * LEAN_PX}px)`;
    const named = spoken && spoken.ref === attached.ref && spoken.addressed !== false && spoken.label !== "";
    chip.style.display = named ? "block" : "none";
    if (named) {
      const above = r.top - PAD - 28;
      chip.style.transform = `translate(${Math.max(4, r.left - PAD)}px, ${above >= 4 ? above : r.bottom + PAD + 6}px)`;
    }
  }

  const overlay: HandsOverlay = {
    pointer(p) {
      at = p;
      layout();
    },
    attach(t) {
      attached = t;
      // The highlight takes the corners of what it is on.
      const own = t ? Number.parseFloat(doc.defaultView?.getComputedStyle?.(t.element).borderTopLeftRadius ?? "") : NaN;
      corner = (Number.isFinite(own) ? Math.max(own, 6) : 7) + PAD;
      layout();
    },
    target(t) {
      spoken = t;
      chip.textContent = t ? t.label : "";
      layout();
    },
    lean(x, y) {
      lean = still ? { x: 0, y: 0 } : { x, y };
      layout();
    },
    holding(share) {
      fill.style.transform = `scaleX(${share})`;
    },
    grab(on) {
      if (!still) ring.style.transition = on ? "none" : GLIDES;
      layout();
    },
    refresh() {
      const win = doc.defaultView;
      if (win?.requestAnimationFrame) win.requestAnimationFrame(layout);
      else layout();
    },
    camera(on) {
      cam.style.display = on && indicator ? "flex" : "none";
    },
    handlers: {
      onPointer: (p) => overlay.pointer(p),
      onAttach: (t) => overlay.attach(t),
      onTarget: (t) => overlay.target(t),
      onLean: (x, y) => overlay.lean(x, y),
      onHolding: (share) => overlay.holding(share),
      onGrab: () => overlay.grab(true),
      onPan: () => overlay.refresh(),
      onRelease: () => overlay.grab(false),
      onStatus(s, detail) {
        // The fake-hand driver uses no camera, so it shows no camera indicator.
        if (s === "starting") fake = detail === "fake";
        overlay.camera(!fake && (s === "starting" || s === "on" || s === "lost"));
      },
    },
    destroy() {
      layer.remove();
    },
  };
  return overlay;
}
