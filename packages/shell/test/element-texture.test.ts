import type { WebGPURenderer } from "three/webgpu";
import { expect, it } from "vitest";
import type { CanvasWithGeometry } from "../src/engine/engine.ts";
import { ElementTexture } from "../src/scene/elementTexture.ts";

it("keeps the panel texture while the browser has no cached paint and resizes it when paint returns", () => {
  let visible = true;
  let width = 80;
  const canvas = {
    getElementImageDefaultSize: () => {
      if (!visible) throw new DOMException("No cached paint record for element", "InvalidStateError");
      return { width, height: 50 };
    },
  } as CanvasWithGeometry;
  const renderer = { initTexture() {} } as WebGPURenderer;
  const panel = new ElementTexture({} as HTMLElement, canvas, renderer);
  try {
    expect(panel.sync(100, 100, 1)).toBe(true);
    const original = panel.texture;
    visible = false;
    expect(panel.sync(100, 100, 1)).toBe(false);
    expect(panel.texture).toBe(original);
    visible = true;
    width = 90;
    expect(panel.sync(100, 100, 1)).toBe(true);
    expect(panel.width).toBe(90);
  } finally {
    panel.dispose();
  }
});
