// The hand as a third source of the focus signal, and as the camera of the canvas. Off by default.
import { createHandsOverlay, handsDriverFromUrl, startHands } from "@egg/hands";
import { setFocus } from "./focus.ts";
import { getState, setState, toast } from "./state.ts";
import { panBy, zoomBy } from "./stage/canvas-store.ts";
import { speechActive } from "./stage/voice.ts";

let running: { stop(): void } | null = null;
let overlay: ReturnType<typeof createHandsOverlay> | null = null;

export function toggleHands(): void {
  if (running) { running.stop(); overlay?.destroy(); running = null; overlay = null; setState({ hands: false }); return; }
  overlay = createHandsOverlay(document.body);
  const o = overlay;
  let last = { x: 0, y: 0 };
  running = startHands({
    ...o.handlers,
    driver: handsDriverFromUrl(location.search),
    speechActive,
    onPointer: (p) => { last = p; o.handlers.onPointer?.(p); },
    // Target changes are pushed after 250 ms of stability. Speech is the click.
    onTarget: (t) => { o.handlers.onTarget?.(t); setFocus(t ? { ref: t.ref, kind: t.kind, label: t.label, source: "hand" } : null); },
    // A dwell selects when no speech follows.
    onDwell: (t) => { const el = t.element as HTMLElement; (el.querySelector<HTMLElement>("button, input, [contenteditable]") ?? el).click(); },
    onPan: (dx, dy) => { if (getState().nav.stage !== "closed") panBy(dx, dy); else document.elementFromPoint(last.x, last.y)?.closest(".egg-view-body, .egg-reading")?.scrollBy(0, -dy); },
    onZoom: (factor, cx, cy) => { if (getState().nav.stage !== "closed") zoomBy(factor, cx, cy); },
    onStatus: (s, detail) => { o.handlers.onStatus?.(s, detail); if (s === "error") { toast(detail ?? "Camera unavailable"); if (running) toggleHands(); } },
  });
  setState({ hands: true });
}
