// A shader that is not written yet stops the page while it is written: up to half a second for each new kind of
// thing that comes into view (a visitor's hair, a shape's shadow). three can also write one while the page goes on,
// and leaves the thing undrawn until it is ready; it does so only when asked to prepare something ahead. This asks
// for the same in every frame: something of a new kind shows a moment late, and the page does not stop.
//
// When the lights change (day to night, the first frame) every lit shader is written again, for things already on
// show. Those are written at once as before: the other way the whole world would go out for a second.
import type { WebGPURenderer } from "three/webgpu";

type Drawn = { lightsNode?: { getLights?: () => unknown[] } | null };
type Backend = { parallel?: unknown; createRenderPipeline?: (drawn: Drawn, waiting: Promise<void>[] | null) => void };

/** After the lights change, shaders are written at once for this long. */
const AT_ONCE_MS = 1200;

export function lateShaders(renderer: WebGPURenderer): void {
  const backend = renderer.backend as unknown as Backend;
  const write = backend.createRenderPipeline;
  // Without the browser's side of it (KHR_parallel_shader_compile), or on a three that does this another way, nothing changes.
  if (typeof write !== "function" || !backend.parallel) return;
  const waiting: Promise<void>[] = [];
  let lights = -1, atOnceUntil = 0;
  backend.createRenderPipeline = (drawn, asked) => {
    if (asked !== null) return write.call(backend, drawn, asked);
    const now = performance.now();
    const count = drawn.lightsNode?.getLights?.().length ?? lights;
    if (count !== lights) { lights = count; atOnceUntil = now + AT_ONCE_MS; }
    if (now < atOnceUntil) return write.call(backend, drawn, null);
    waiting.length = 0;
    write.call(backend, drawn, waiting);
  };
}
