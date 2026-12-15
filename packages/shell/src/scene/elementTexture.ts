import { DataTexture, LinearFilter, RGBAFormat, SRGBColorSpace } from "three/webgpu";
import type { WebGPURenderer } from "three/webgpu";
import type { CanvasWithGeometry } from "../engine/engine.ts";

/**
 * HTML-in-Canvas, as shipped in Chrome 157: draws a live DOM element into a GPU texture.
 *
 * three.js r187's own HTMLTexture still calls the origin-trial names (`texElementImage2D`,
 * `copyElementImageToTexture`, `layoutsubtree`), sizes the texture in CSS px, and keeps one `onpaint`
 * handler per canvas. So the shell allocates a plain texture at device-pixel size and draws the
 * element into three's GPU texture itself. Row 0 of the texture is the element's top edge.
 */

type Backend = {
  isWebGPUBackend?: boolean;
  device?: { queue: Record<string, unknown> };
  gl?: WebGL2RenderingContext & Record<string, unknown>;
  state?: { bindTexture(target: number, texture: unknown): void; unbindTexture(): void; pixelStorei(name: number, value: unknown): void };
  get(texture: unknown): { texture?: unknown; textureGPU?: unknown };
};

type Draw = (...args: unknown[]) => void;

const live = new Set<ElementTexture>();
const byElement = new WeakMap<Element, ElementTexture>();

export class ElementTexture {
  texture: DataTexture;
  /** At least one draw has landed. */
  ok = false;
  error: unknown = null;
  private dirty = true;
  private painted = false;
  /** Texture size, device px. */
  width = 0;
  height = 0;
  private el: HTMLElement;
  private canvas: CanvasWithGeometry;
  private renderer: WebGPURenderer;

  constructor(el: HTMLElement, canvas: HTMLCanvasElement, renderer: WebGPURenderer) {
    this.el = el;
    this.canvas = canvas;
    this.renderer = renderer;
    this.texture = this.allocate(2, 2);
    live.add(this);
    byElement.set(el, this);
  }

  /** Call every frame. Returns true when the texture object was replaced. */
  sync(cssW: number, cssH: number, dpr: number): boolean {
    let size: ReturnType<NonNullable<CanvasWithGeometry["getElementImageDefaultSize"]>> | undefined;
    try {
      size = this.canvas.getElementImageDefaultSize?.(this.el);
    } catch (error) {
      // Chromium drops the paint record when a panel is hidden or before its first paint.
      if (error instanceof DOMException && error.name === "InvalidStateError") return false;
      throw error;
    }
    const usable = (n: number | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n >= 1;
    // Before the canvas buffer has its real size the browser reports sizes in a stretched grid.
    // A panel is never larger than its own device pixels, so that is the ceiling.
    const maxW = Math.ceil(cssW * dpr) + 1;
    const maxH = Math.ceil(cssH * dpr) + 1;
    const w = Math.max(1, Math.min(maxW, Math.ceil((usable(size?.width) ? size.width : cssW * dpr) - 0.01)));
    const h = Math.max(1, Math.min(maxH, Math.ceil((usable(size?.height) ? size.height : cssH * dpr) - 0.01)));
    let replaced = false;
    if (w !== this.width || h !== this.height) {
      this.texture.dispose();
      this.texture = this.allocate(w, h);
      this.dirty = true;
      replaced = true;
      this.canvas.requestPaint?.();
    }
    if (this.dirty && this.painted) this.draw();
    return replaced;
  }

  /** The browser repainted this element. Draw while its paint record is fresh. */
  onPaint(): void {
    this.painted = true;
    this.dirty = true;
    this.draw();
  }

  /** Still waiting for a draw: never drawn, or resized since. */
  get waiting(): boolean { return this.dirty || !this.ok; }

  dispose(): void {
    live.delete(this);
    // A newer texture may already own this element. Only the owner may remove the entry.
    if (byElement.get(this.el) === this) byElement.delete(this.el);
    this.texture.dispose();
  }

  private allocate(w: number, h: number): DataTexture {
    this.width = w;
    this.height = h;
    const texture = new DataTexture(new Uint8Array(w * h * 4).fill(255), w, h, RGBAFormat);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = texture.magFilter = LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    this.renderer.initTexture(texture);
    return texture;
  }

  private draw(): void {
    const backend = (this.renderer as unknown as { backend: Backend }).backend;
    const data = backend.get(this.texture);
    try {
      if (backend.isWebGPUBackend && backend.device) {
        if (!data.texture) return;
        const queue = backend.device.queue;
        if (typeof queue.drawElementImageToTexture === "function") {
          (queue.drawElementImageToTexture as Draw).call(queue, { source: this.el }, { texture: data.texture });
        } else if (typeof queue.copyElementImageToTexture === "function") {
          const dest = { destination: { texture: data.texture }, width: this.width, height: this.height };
          (queue.copyElementImageToTexture as Draw).call(queue, { source: this.el }, dest);
        } else throw new Error("GPUQueue cannot draw elements");
      } else if (backend.gl && backend.state) {
        if (!data.textureGPU) return;
        const gl = backend.gl;
        backend.state.bindTexture(gl.TEXTURE_2D, data.textureGPU);
        backend.state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        backend.state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        if (typeof gl.texElementSubImage2D === "function") {
          (gl.texElementSubImage2D as Draw).call(gl, gl.TEXTURE_2D, 0, 0, 0, this.el);
        } else if (typeof gl.texElementImage2D === "function") {
          (gl.texElementImage2D as Draw).call(gl, gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.el);
        } else throw new Error("WebGL2 cannot draw elements");
        backend.state.unbindTexture();
      } else throw new Error("unknown renderer backend");
      this.dirty = false;
      this.ok = true;
      this.error = null;
    } catch (e) {
      // No paint record yet, or the API is missing. Keep it dirty; the next paint tries again.
      this.error = e;
    }
  }
}

type PaintEvent = Event & { changedElements?: Element[] };

/**
 * One paint listener for the whole canvas. three's HTMLTexture uses a single `onpaint` property,
 * which a second texture would overwrite.
 */
export function listenForPaint(canvas: HTMLCanvasElement, onPainted: () => void): () => void {
  const handler = (event: Event) => {
    const changed = (event as PaintEvent).changedElements;
    const drawn = new Set<ElementTexture>();
    if (changed) for (const el of changed) { const t = byElement.get(el); if (t) { t.onPaint(); drawn.add(t); } }
    // A panel whose content has not changed since it was placed is not in the list, and still needs its first
    // draw. Inside a paint every drawable element's record is fresh, so anything waiting is drawn now.
    for (const t of live) if (!drawn.has(t) && (!changed || t.waiting)) t.onPaint();
    onPainted();
  };
  canvas.addEventListener("paint", handler);
  (canvas as CanvasWithGeometry).requestPaint?.();
  return () => canvas.removeEventListener("paint", handler);
}
