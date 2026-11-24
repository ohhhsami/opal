import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Demo } from "./Demo.tsx";
import { mockHtmlInCanvas } from "./mockHtmlInCanvas.ts";

const params = new URLSearchParams(location.search);
if (params.has("mock")) mockHtmlInCanvas(params.get("mock") === "fail");

if (params.get("raf") === "timer") {
  // The built-in browser pane throttles requestAnimationFrame when it is not in view.
  // A 60 Hz timer lets the frame budget be measured there. Never used by the shell itself.
  let id = 0;
  const pending = new Map<number, FrameRequestCallback>();
  window.requestAnimationFrame = (fn) => (pending.set(++id, fn), id);
  window.cancelAnimationFrame = (n) => void pending.delete(n);
  setInterval(() => {
    const run = [...pending.values()];
    pending.clear();
    const now = performance.now();
    run.forEach((fn) => fn(now));
  }, 1000 / 60);
}

if (params.has("gl")) (globalThis as { __eggForceWebGL?: boolean }).__eggForceWebGL = true;
if (params.has("reduced")) {
  // Stands in for the system's reduced-motion setting, which the test browser cannot switch.
  const real = window.matchMedia.bind(window);
  window.matchMedia = (q) => (q.includes("prefers-reduced-motion") ? ({ ...real(q), matches: true, addEventListener() {}, removeEventListener() {} } as MediaQueryList) : real(q));
}

createRoot(document.getElementById("root")!).render(params.has("strict") ? <StrictMode><Demo /></StrictMode> : <Demo />);
