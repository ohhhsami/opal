import { roomBlur } from "./blur.ts";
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
/** Blurred past VEIL_ON CSS px the room is veiled, and stays so until the blur is back under VEIL_OFF. */
const VEIL_ON = 16;
const VEIL_OFF = 8;
/** Veiled: half a device pixel per CSS px, 30 frames a second while anything moves and 20 at rest. */
const VEILED_RATIO = 0.5;
const VEILED_MS = 1000 / 30;
const VEILED_REST_MS = 1000 / 20;

/**
 * The frame budget: every display frame while anything moves, 30 a second at rest, nothing while
 * the window is hidden. The pixel ratio is capped at 2 and drops to 1.5 for travel on a slow GPU.
 * Under a heavy blur (blur.ts) the room is drawn at a quarter of the pixels or fewer, and less often:
 * the blur hides the detail, and the GPU is left to whoever stands in front of it.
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
  let veiled = false;

  const ratio = () => Math.min(engine.view.dpr, veiled ? VEILED_RATIO : low ? 1.5 : 2);

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    if (engine.covered && engine.frames>0) return;
    const blur = engine.arrivals.firstBus() ? 0 : roomBlur();
    if (veiled ? blur < VEIL_OFF : blur >= VEIL_ON) {
      veiled = !veiled;
      opts.setRatio(ratio());
      kicked = true;
    }
    const active = engine.isActive(now);
    const gap = veiled ? (active ? VEILED_MS : VEILED_REST_MS) : active ? 0 : REST_MS;
    if (!kicked && now - last < gap - 1.5) return;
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
