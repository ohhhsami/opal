// The one focus signal: what the user is indicating right now. Mouse hover, keyboard focus and the hand
// pointer all set it. Nothing else in the app knows which source was used.
import type { Focus } from "@egg/schema";
import { getState, setState } from "./state.ts";

const listeners = new Set<(f: Focus | null, before: Focus | null) => void>();

export function setFocus(next: Omit<Focus, "at"> | null): void {
  const before = getState().focus;
  if (before?.ref === next?.ref && before?.source === next?.source) return;
  // The hand outranks a resting mouse: a mouse that has not moved does not steal the target back.
  const focus = next ? { ...next, at: Date.now() } : null;
  setState({ focus });
  for (const l of listeners) l(focus, before);
}

/** Give a studio list item the same address and pointing behaviour as a page block. */
export function focusProps(kind: string, id: string, label: string) {
  const ref = `${kind}:${id}`;
  return {
    "data-egg-ref": ref, "data-egg-kind": kind, "data-egg-label": label,
    onMouseEnter: () => setFocus({ ref, kind, label, source: "mouse" }),
    onFocus: () => setFocus({ ref, kind, label, source: "keyboard" }),
  };
}

export function onFocus(listener: (f: Focus | null, before: Focus | null) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Splits an address such as "page:p_orders/view:v_main/record:r_1/field:f_status" into its parts. */
export function parseRef(ref: string): Record<string, string> {
  return Object.fromEntries(ref.split("/").map((part) => { const i = part.indexOf(":"); return [part.slice(0, i), part.slice(i + 1)]; }));
}

/** What the hatchling says when asked "what is this?": the reason recorded for that block or field. Never drawn. */
export function whyOf(ref: string): string | null {
  const el = document.querySelector(`[data-egg-ref="${CSS.escape(ref)}"]`);
  return el?.getAttribute("data-egg-why") ?? null;
}
