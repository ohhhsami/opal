// Finds the stops in the app's DOM: cards, buttons and inputs, and only those a person can actually see.
import type { HandTarget, TargetRect, View } from "../types.ts";

/** `addressed`: the element carries its own `data-egg-ref`. Otherwise `ref` is only a key for this element. */
export type DomTarget = TargetRect & { element: Element; addressed: boolean };

export const ADDRESS_SELECTOR = "[data-egg-ref]";
export const CONTROL_SELECTOR =
  "button, input:not([type='hidden']), select, textarea, a[href], [role='button'], [contenteditable=''], [contenteditable='true']";
export const TARGET_SELECTOR = `${ADDRESS_SELECTOR}, ${CONTROL_SELECTOR}`;

/** Set aside (inert, hidden from assistive tech, disabled), faded out, or hidden by style. */
function setAside(element: Element): boolean {
  if (element.closest?.("[inert], [aria-hidden='true'], [aria-disabled='true'], :disabled")) return true;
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

// A control with no address of its own is known by the element itself, for as long as it is in the page.
const keys = new WeakMap<Element, string>();
let nextKey = 1;
function keyOf(element: Element): string {
  let key = keys.get(element);
  if (!key) keys.set(element, (key = `ui:${nextKey++}`));
  return key;
}

function kindOf(element: Element): string {
  const tag = element.tagName?.toLowerCase();
  if (tag === "a") return "link";
  return tag === "input" || tag === "select" || tag === "textarea" || element.hasAttribute?.("contenteditable") ? "input" : "button";
}

function nameOf(element: Element): string {
  const said = element.getAttribute("aria-label") ?? element.getAttribute("title") ?? element.getAttribute("placeholder");
  return (said ?? element.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
}

/**
 * The stops, as a flat list. Only the innermost count: a card that holds buttons is not a stop, its buttons are.
 * The one exception is an addressed thing that holds a single control (a field and its input): the thing is the stop.
 */
export function collectTargets(root: ParentNode, view: View): DomTarget[] {
  const seen: { element: Element; r: DOMRect; addressed: boolean }[] = [];
  for (const element of root.querySelectorAll(TARGET_SELECTOR)) {
    const r = element.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.right < 0 || r.bottom < 0 || r.left > view.width || r.top > view.height) continue;
    if (setAside(element) || covered(element, r, view)) continue;
    seen.push({ element, r, addressed: !!element.getAttribute("data-egg-ref") });
  }

  // Who holds whom, among what was seen.
  const index = new Map(seen.map((s, i) => [s.element, i]));
  const holder: number[] = seen.map(() => -1);
  const held: number[] = seen.map(() => 0);
  seen.forEach((s, i) => {
    let up = s.element.parentElement?.closest?.(TARGET_SELECTOR) ?? null;
    while (up && !index.has(up)) up = up.parentElement?.closest?.(TARGET_SELECTOR) ?? null;
    if (!up) return;
    holder[i] = index.get(up)!;
    held[holder[i]]++;
  });

  // Addressed things that stand for the one plain control they hold.
  const stands = new Set<number>();
  seen.forEach((s, i) => {
    const h = holder[i];
    if (held[i] === 0 && !s.addressed && h >= 0 && seen[h].addressed && held[h] === 1) stands.add(h);
  });

  const out: DomTarget[] = [];
  seen.forEach((s, i) => {
    if (held[i] === 0 ? stands.has(holder[i]) : !stands.has(i)) return;
    const e = s.element;
    out.push({
      ref: s.addressed ? e.getAttribute("data-egg-ref")! : keyOf(e),
      kind: s.addressed ? (e.getAttribute("data-egg-kind") ?? "") : kindOf(e),
      label: s.addressed ? (e.getAttribute("data-egg-label") ?? "") : nameOf(e),
      left: s.r.left,
      top: s.r.top,
      width: s.r.width,
      height: s.r.height,
      element: e,
      addressed: s.addressed,
    });
  });
  return out;
}

/** What the app is told. A plain control inside a card speaks for the card: that is what the voice hears. */
export function toHandTarget(t: DomTarget): HandTarget {
  if (t.addressed) return { ref: t.ref, kind: t.kind, label: t.label, element: t.element, addressed: true };
  const within = t.element.closest?.(ADDRESS_SELECTOR);
  if (!within) return { ref: t.ref, kind: t.kind, label: t.label, element: t.element, addressed: false };
  return {
    ref: within.getAttribute("data-egg-ref") ?? t.ref,
    kind: within.getAttribute("data-egg-kind") ?? "",
    label: within.getAttribute("data-egg-label") ?? "",
    element: t.element,
    addressed: true,
  };
}
