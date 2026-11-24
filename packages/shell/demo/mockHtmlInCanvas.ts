/**
 * A stand-in for HTML-in-Canvas, for browsers older than Chrome 157. `?mock=1` turns it on.
 *
 * It fakes only the API surface, so the shell's real canvas path runs: detection, texture
 * allocation at device-pixel size, the draw call, and the geometry updates. In place of the
 * element's own pixels it draws a test card whose one-pixel lines show whether texture and screen
 * line up. It cannot make the panel's DOM visible or clickable; only a real browser can.
 */
export function mockHtmlInCanvas(broken = false): void {
  const proto = HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
  if ("requestPaint" in proto) return;
  const geometry = new WeakMap<Element, DOMMatrix>();
  const w = window as unknown as { __mockGeometry?: WeakMap<Element, DOMMatrix>; __mockDraws?: number };
  w.__mockGeometry = geometry;
  w.__mockDraws = 0;

  Object.defineProperty(proto, "content", {
    get(this: HTMLCanvasElement) {
      return this.getAttribute("content") ?? "";
    },
  });
  proto.updateElementGeometry = function (el: Element, init: { canvasTransform: DOMMatrix }) {
    geometry.set(el, init.canvasTransform);
  };
  proto.clearElementGeometry = function (el: Element) {
    geometry.delete(el);
  };
  proto.getElementImageDefaultSize = function (el: HTMLElement) {
    // Canvas children have no layout box without the real feature, so read the size the shell set.
    return { width: Math.ceil(parseFloat(el.style.width) * devicePixelRatio), height: Math.ceil(parseFloat(el.style.height) * devicePixelRatio) };
  };
  proto.requestPaint = function (this: HTMLCanvasElement) {
    requestAnimationFrame(() => {
      const event = new Event("paint") as Event & { changedElements: Element[] };
      event.changedElements = [...this.children];
      this.dispatchEvent(event);
    });
  };

  const queue = (window as unknown as { GPUQueue?: { prototype: Record<string, unknown> } }).GPUQueue;
  if (!queue) return;
  queue.prototype.drawElementImageToTexture = function (
    this: { copyExternalImageToTexture(s: unknown, d: unknown, size: number[]): void },
    src: { source: HTMLElement },
    dst: { texture: { width: number; height: number } },
  ) {
    // `?mock=fail` stands for a browser that claims the feature and then cannot draw.
    if (broken) throw new Error("mock: no paint record");
    const { width, height } = dst.texture;
    const card = document.createElement("canvas");
    card.width = width;
    card.height = height;
    const c = card.getContext("2d")!;
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, width, height);
    // One-pixel black and white stripes: they turn grey the moment texels and pixels drift apart.
    for (let x = 40; x < 240; x += 2) c.fillRect(x, 40, 0, 0), ((c.fillStyle = "#000"), c.fillRect(x, 40, 1, 60));
    for (let y = 40; y < 100; y += 2) c.fillRect(280, y, 200, 1);
    c.fillStyle = "#f2a93b";
    c.fillRect(0, 0, 24, 24);
    c.fillStyle = "#1c1c1e";
    c.font = `${15 * devicePixelRatio}px system-ui`;
    c.fillText(`top left · ${src.source.dataset.panel} · ${width}×${height}`, 40, 150 * (devicePixelRatio / 2) + 60);
    this.copyExternalImageToTexture({ source: card }, { texture: dst.texture }, [width, height]);
    w.__mockDraws = (w.__mockDraws ?? 0) + 1;
  };
}
