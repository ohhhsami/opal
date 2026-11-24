import type { ShellPath } from "./types.ts";

type DrawableCanvas = HTMLCanvasElement & { content?: string };

/** HTML-in-Canvas as shipped in Chrome 157: `<canvas content="drawable">`. */
export function supportsHtmlInCanvas(): boolean {
  if (typeof document === "undefined") return false;
  const c = document.createElement("canvas") as DrawableCanvas;
  c.setAttribute("content", "drawable");
  return c.content === "drawable" && typeof (c as unknown as { updateElementGeometry?: unknown }).updateElementGeometry === "function";
}

export function supports3d(): boolean {
  if (typeof document === "undefined") return false;
  if (typeof navigator !== "undefined" && "gpu" in navigator) return true;
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Picks the rendering path. `?shell=flat|css3d|canvas` wins when the browser can honour it.
 * Reduced motion keeps the chosen path: the room then cuts and cross-fades instead of travelling.
 */
export function detectPath(): ShellPath {
  if (typeof window === "undefined") return "flat";
  const forced = new URLSearchParams(window.location.search).get("shell");
  const can3d = supports3d();
  const canCanvas = can3d && supportsHtmlInCanvas();
  if (forced === "flat") return "flat";
  if (forced === "css3d" && can3d) return "css3d";
  if (forced === "canvas" && canCanvas) return "canvas";
  if (!can3d) return "flat";
  return canCanvas ? "canvas" : "css3d";
}
