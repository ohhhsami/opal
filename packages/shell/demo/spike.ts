/**
 * The Phase 0 shell spike as a self-check. Open the demo, travel into a module, then run
 * `eggSpike()` in the console. It reports what the plan asks the spike to prove.
 */
type EngineLike = {
  level: string;
  navigate(level: string, key: string, now?: number): void;
  update(now: number): void;
  syncDom(): void;
  debug: { renderer: { backend: { isWebGPUBackend?: boolean; device?: { queue: { onSubmittedWorkDone(): Promise<void> } } } }; render(now: number): void } | null;
  path: string;
  fps: number;
  view: { w: number; h: number; dpr: number };
  canvas: HTMLCanvasElement | null;
  camMoving: boolean;
  panels: Map<string, { id: string; el: HTMLElement; w: number; h: number; atRest: boolean; target: { left: number; top: number }; props: { slot: string } }>;
};

export function installSpike(): void {
  const w = window as unknown as { __eggShell?: EngineLike; eggSpike?: () => unknown; eggBench?: () => Promise<unknown> };
  /**
   * Draws a 600 ms travel as 120 frames back to back and waits for the GPU to finish them.
   * The result is the cost of one travel frame, without the display's own pacing.
   */
  w.eggBench = async () => {
    const engine = w.__eggShell;
    if (!engine?.debug) return { error: "no shell" };
    const { renderer, render } = engine.debug;
    const frames = 120;
    const start = performance.now();
    engine.navigate(engine.level === "room" ? "module" : "room", engine.level === "room" ? "people" : "", start);
    for (let i = 0; i < frames; i++) {
      const now = start + (i * 600) / frames;
      engine.update(now);
      engine.syncDom();
      render(now);
    }
    const cpu = performance.now() - start;
    await renderer.backend.device?.queue.onSubmittedWorkDone();
    const total = performance.now() - start;
    return { backend: renderer.backend.isWebGPUBackend ? "webgpu" : "webgl2", frames, cpuMsPerFrame: +(cpu / frames).toFixed(2), msPerFrame: +(total / frames).toFixed(2) };
  };
  w.eggSpike = () => {
    const engine = w.__eggShell;
    if (!engine) return { error: "no shell" };
    const canvas = engine.canvas;
    const dpr = window.devicePixelRatio;
    const panels = [...engine.panels.values()].map((p) => {
      const field = p.el.querySelector<HTMLElement>("input, textarea, [contenteditable]");
      let hit: boolean | null = null;
      let at: number[] | null = null;
      if (field && p.atRest && canvas) {
        // Where the field should be on screen, from the panel's resting place and the field's offset.
        const room = canvas.getBoundingClientRect();
        const x = room.left + p.target.left + field.offsetLeft + field.offsetWidth / 2;
        const y = room.top + p.target.top + field.offsetTop + field.offsetHeight / 2;
        const found = document.elementFromPoint(x, y);
        hit = found === field || !!found?.closest("[data-panel]")?.contains(field);
        at = [Math.round(x), Math.round(y)];
      }
      return {
        id: p.id,
        slot: p.props.slot,
        atRest: p.atRest,
        css: [p.w, p.h],
        onDevicePixels: Number.isInteger(+(p.target.left * dpr).toFixed(4)) && Number.isInteger(+(p.target.top * dpr).toFixed(4)),
        fieldHit: hit,
        fieldAt: at,
      };
    });
    return {
      path: engine.path,
      htmlInCanvas: canvas?.getAttribute("content") === "drawable" && (canvas as unknown as { content?: string }).content === "drawable",
      dpr,
      canvasBuffer: canvas ? [canvas.width, canvas.height] : null,
      canvasDevicePx: canvas ? [Math.round(canvas.clientWidth * dpr), Math.round(canvas.clientHeight * dpr)] : null,
      travelling: engine.camMoving,
      fps: engine.fps,
      panels,
    };
  };
}
