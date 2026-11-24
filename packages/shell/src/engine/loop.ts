import type { Engine } from "./engine.ts";

export type Loop = { kick(): void; stop(): void };

type Options = {
  /** Draw one frame. */
  render(now: number): void;
  /** Set the pixel ratio, already capped. */
  setRatio(ratio: number): void;
  /** Three frames in a row threw. */
  onError(error: unknown): void;
};

const REST_MS = 1000 / 30;

/**
 * The frame budget: every display frame while anything moves, 30 a second at rest, nothing while
 * the window is hidden. The pixel ratio is capped at 2 and drops to 1.5 for travel on a slow GPU.
 */
export function startLoop(engine: Engine, opts: Options): Loop {
  let raf = 0;
  let last = 0;
  let kicked = true;
  let frames = 0;
  let fpsAt = performance.now();
  let slowTravels = 0;
  let travelMs = 0;
  let travelFrames = 0;
  let wasTravelling = false;
  let low = false;
  let failures = 0;

  const ratio = () => Math.min(engine.view.dpr, low ? 1.5 : 2);

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const active = engine.isActive(now);
    if (!active && !kicked && now - last < REST_MS - 1.5) return;
    const dt = now - last;
    last = now;
    kicked = false;

    const travelling = engine.camMoving;
    if (travelling && wasTravelling && dt < 200) {
      travelMs += dt;
      travelFrames++;
    }
    if (travelling !== wasTravelling) {
      if (!travelling && travelFrames > 8) slowTravels = travelMs / travelFrames > 21 ? slowTravels + 1 : 0;
      travelMs = travelFrames = 0;
      const next = travelling && slowTravels >= 2 && engine.view.dpr > 1.5;
      if (next !== low) {
        low = next;
        opts.setRatio(ratio());
      }
      wasTravelling = travelling;
    }

    try {
      engine.update(now);
      engine.syncDom();
      opts.render(now);
      failures = 0;
    } catch (e) {
      // A frame that keeps throwing means this path cannot draw here. Hand it back to the room.
      if (++failures === 3) opts.onError(e);
      if (failures >= 3) return;
    }

    frames++;
    engine.frames++;
    if (now - fpsAt >= 1000) {
      engine.setFps(Math.round((frames * 1000) / (now - fpsAt)));
      frames = 0;
      fpsAt = now;
    }
  };

  const onVisibility = () => {
    cancelAnimationFrame(raf);
    if (document.hidden) return;
    last = 0;
    fpsAt = performance.now();
    frames = 0;
    raf = requestAnimationFrame(tick);
  };
  document.addEventListener("visibilitychange", onVisibility);
  onVisibility();

  return {
    kick: () => {
      kicked = true;
    },
    stop: () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
    },
  };
}
