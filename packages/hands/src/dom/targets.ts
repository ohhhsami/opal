// Finds the addressable targets in the app's DOM.
import type { HandTarget, TargetRect, View } from "../types.ts";

export type DomTarget = TargetRect & { element: Element };

export const TARGET_SELECTOR = "[data-egg-ref]";

export function collectTargets(root: ParentNode, view: View): DomTarget[] {
  const out: DomTarget[] = [];
  for (const element of root.querySelectorAll(TARGET_SELECTOR)) {
    const ref = element.getAttribute("data-egg-ref");
    if (!ref) continue;
    const r = element.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.right < 0 || r.bottom < 0 || r.left > view.width || r.top > view.height) continue;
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
