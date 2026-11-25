// Finds the addressable targets in the app's DOM: only those a person can actually see.
import type { HandTarget, TargetRect, View } from "../types.ts";

export type DomTarget = TargetRect & { element: Element };

export const TARGET_SELECTOR = "[data-egg-ref]";

/** Set aside (inert, hidden from assistive tech), faded out, or hidden by style. */
function setAside(element: Element): boolean {
  if (element.closest?.("[inert], [aria-hidden='true']")) return true;
  const check = (element as HTMLElement).checkVisibility;
  return typeof check === "function" && !check.call(element, { opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
}

/** Something else is drawn over every sampled point of the target's visible part. */
function covered(element: Element, r: DOMRect, view: View): boolean {
  const doc = element.ownerDocument;
  if (!doc?.elementFromPoint) return false;
  const left = Math.max(r.left, 0), right = Math.min(r.right, view.width);
  const top = Math.max(r.top, 0), bottom = Math.min(r.bottom, view.height);
  const ix = Math.min(4, (right - left) / 4), iy = Math.min(4, (bottom - top) / 4);
  const cx = (left + right) / 2, cy = (top + bottom) / 2;
  const points: [number, number][] = [[cx, cy], [left + ix, top + iy], [right - ix, top + iy], [left + ix, bottom - iy], [right - ix, bottom - iy]];
  for (const [x, y] of points) {
    const hit = doc.elementFromPoint(x, y);
    if (hit && (hit === element || element.contains(hit))) return false;
  }
  return true;
}

export function collectTargets(root: ParentNode, view: View): DomTarget[] {
  const out: DomTarget[] = [];
  for (const element of root.querySelectorAll(TARGET_SELECTOR)) {
    const ref = element.getAttribute("data-egg-ref");
    if (!ref) continue;
    const r = element.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.right < 0 || r.bottom < 0 || r.left > view.width || r.top > view.height) continue;
    if (setAside(element) || covered(element, r, view)) continue;
    out.push({
      ref,
      kind: element.getAttribute("data-egg-kind") ?? "",
      label: element.getAttribute("data-egg-label") ?? "",
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
      element,
    });
  }
  return out;
}

export function toHandTarget(t: DomTarget): HandTarget {
  return { ref: t.ref, kind: t.kind, label: t.label, element: t.element };
}
