import { createRoot, events, extend } from "@react-three/fiber";
import type { RootState } from "@react-three/fiber";
import { Group, Mesh, VSMShadowMap, WebGPURenderer } from "three/webgpu";
import type { Engine } from "../engine/engine.ts";
import { startLoop } from "../engine/loop.ts";
import type { Loop } from "../engine/loop.ts";
import { Scene } from "./Scene.tsx";

export type SceneHandle = { renderer: WebGPURenderer; kick(): void; fail(error: unknown): void };

// The scene's JSX uses only these two. Everything else is built by hand and mounted as a primitive.
extend({ Group, Mesh });

const teardown = new WeakMap<HTMLCanvasElement, Promise<void>>();

/**
 * Starts the renderer and the scene on a canvas the DOM owns. React Three Fiber renders the scene
 * through its own root; this canvas can therefore keep DOM children, which HTML-in-Canvas needs.
 */
export function mountScene(engine: Engine, canvas: HTMLCanvasElement, room: HTMLElement, onFail: (e: unknown) => void): () => void {
  let dead = false;
  let loop: Loop | null = null;
  let observer: ResizeObserver | null = null;
  let devices: ResizeObserver | null = null;
  let root: ReturnType<typeof createRoot<HTMLCanvasElement>> | null = null;
  let renderer: WebGPURenderer | null = null;

  const measure = (entry?: ResizeObserverEntry) => {
    const cssW = entry?.contentRect.width ?? room.clientWidth;
    const cssH = entry?.contentRect.height ?? room.clientHeight;
    const device = entry?.devicePixelContentBoxSize?.[0];
    const win = window.devicePixelRatio || 1;
    const boxed = device && cssW > 0 ? device.inlineSize / cssW : 0;
    // The device-pixel box is the truth when it agrees with the window. Where it reports CSS pixels instead
    // (seen under device emulation), the window's ratio is used so text is never drawn at half resolution.
    const dpr = boxed && Math.abs(boxed - win) < 0.26 ? boxed : win;
    const ratio = Math.min(dpr, 2);
    // When the ratio is not capped, size from whole device pixels so the buffer matches the screen.
    const exact = device && ratio === dpr && dpr === boxed;
    const w = exact ? (device.inlineSize + 0.001) / ratio : cssW;
    const h = exact ? (device.blockSize + 0.001) / ratio : cssH;
    return { w, h, dpr, ratio };
  };

  const before = teardown.get(canvas) ?? Promise.resolve();
  const started = (async () => {
    // A remount on the same canvas (React strict mode) waits for the last renderer to let go.
    await before;
    if (dead) return;
    // Development only: `__eggForceWebGL` exercises the renderer's own WebGL2 fallback.
    const forceWebGL = !!import.meta.env?.DEV && (globalThis as { __eggForceWebGL?: boolean }).__eggForceWebGL === true;
    // Transparent, so whatever light the app puts behind the room shows through it.
    renderer = new WebGPURenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance", forceWebGL });
    await renderer.init();
    if (dead) return;

    const first = measure();
    engine.setViewport(first.w, first.h, first.dpr);
    root = createRoot(canvas);
    await root.configure({
      gl: renderer as never,
      camera: engine.camera as never,
      frameloop: "never",
      flat: true,
      shadows: { enabled: true, type: VSMShadowMap } as never,
      dpr: first.ratio,
      size: { width: first.w, height: first.h, top: 0, left: 0 },
      // Panels are DOM children of the canvas, so pointer offsets must be taken from the canvas itself.
      events: (store) => ({
        ...events(store),
        compute: (event, state) => {
          const r = canvas.getBoundingClientRect();
          state.pointer.set(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1);
          state.raycaster.setFromCamera(state.pointer, state.camera);
        },
      }),
    });
    if (dead) return;

    const handle: SceneHandle = { renderer, kick: () => loop?.kick(), fail: onFail };
    const store = root.render(<Scene engine={engine} handle={handle} />);
    const state = (): RootState => store.getState();

    const fit = (entries: ResizeObserverEntry[]) => {
      const m = measure(entries[0]);
      if (m.w < 1 || m.h < 1) return;
      engine.setViewport(m.w, m.h, m.dpr);
      state().setDpr(m.ratio);
      state().setSize(m.w, m.h);
      loop?.kick();
    };
    // The room is watched in CSS pixels and in device pixels. The browser's zoom changes the first and leaves
    // the second as it was; a move to another screen can do the reverse. One observer holds one box per element.
    observer = new ResizeObserver(fit);
    observer.observe(room);
    try {
      devices = new ResizeObserver(fit);
      devices.observe(room, { box: "device-pixel-content-box" });
    } catch {
      devices = null;
    }

    if (import.meta.env?.DEV) engine.debug = { renderer, render: (now) => state().advance(now / 1000) };

    loop = startLoop(engine, {
      render: (now) => state().advance(now / 1000),
      setRatio: (ratio) => state().setDpr(ratio),
      onError: (e) => {
        if (!dead) onFail(e);
      },
    });
  })().catch((e) => {
    if (!dead) onFail(e);
  });

  return () => {
    dead = true;
    loop?.stop();
    observer?.disconnect();
    devices?.disconnect();
    teardown.set(
      canvas,
      started.then(() => {
        try {
          root?.unmount();
          renderer?.dispose();
        } catch {
          // Already released.
        }
      }),
    );
  };
}
