// A framework-free overlay: pointer dot, ring on the attached target, its name
// chip, and the camera indicator. Labels and data only (E16).
import type { HandsStatus } from "../types.ts";

type Named = { label: string; ref: string; element: Element };

export type HandsOverlay = {
  pointer(p: { x: number; y: number; visible: boolean }): void;
  /** Ring: the target attached right now. */
  attach(t: Named | null): void;
  /** Chip: the target the hatchling will hear. */
  target(t: Named | null): void;
  camera(on: boolean): void;
  /** Spread into `startHands({ ...overlay.handlers })`. */
  handlers: {
    onPointer(p: { x: number; y: number; visible: boolean }): void;
    onAttach(t: Named | null): void;
    onTarget(t: Named | null): void;
    onStatus(s: HandsStatus, detail?: string): void;
  };
  destroy(): void;
};

const ACCENT = "var(--egg-accent, #ff5a36)";
const INK = "var(--egg-ink, #16161a)";
const SURFACE = "var(--egg-surface, #ffffff)";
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
  const layer = make(doc, parent, "position:fixed;inset:0;pointer-events:none;z-index:2147483000;contain:layout style");
  layer.setAttribute("data-egg-hands-overlay", "");
  const ring = make(
    doc,
    layer,
    `position:absolute;left:0;top:0;display:none;box-sizing:border-box;border:2px solid ${ACCENT};border-radius:10px;transition:opacity 120ms`,
  );
  const chip = make(
    doc,
    layer,
    `position:absolute;left:0;top:0;display:none;max-width:240px;padding:2px 8px;border-radius:999px;background:${SURFACE};color:${INK};border:1px solid ${ACCENT};font:500 12px/18px system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis`,
  );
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
  let fake = false;

  /** Re-measures, so the ring follows a target that scrolls or moves. */
  function layout() {
    if (!attached || !attached.element.isConnected) {
      ring.style.display = "none";
      chip.style.display = "none";
      return;
    }
    const r = attached.element.getBoundingClientRect();
    const pad = 4;
    ring.style.display = "block";
    ring.style.width = `${r.width + pad * 2}px`;
    ring.style.height = `${r.height + pad * 2}px`;
    ring.style.transform = `translate(${r.left - pad}px, ${r.top - pad}px)`;
    const named = spoken && spoken.ref === attached.ref && spoken.label !== "";
    chip.style.display = named ? "block" : "none";
    if (named) {
      const above = r.top - pad - 26;
      chip.style.transform = `translate(${Math.max(4, r.left - pad)}px, ${above >= 4 ? above : r.bottom + pad + 4}px)`;
    }
  }

  const overlay: HandsOverlay = {
    pointer(p) {
      dot.style.display = p.visible ? "block" : "none";
      dot.style.transform = `translate(${p.x}px, ${p.y}px)`;
      layout();
    },
    attach(t) {
      attached = t;
      layout();
    },
    target(t) {
      spoken = t;
      chip.textContent = t ? t.label : "";
      layout();
    },
    camera(on) {
      cam.style.display = on && indicator ? "flex" : "none";
    },
    handlers: {
      onPointer: (p) => overlay.pointer(p),
      onAttach: (t) => overlay.attach(t),
      onTarget: (t) => overlay.target(t),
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
