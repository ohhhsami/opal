// One hatchling's cursor on screen: a small canvas that follows its balls around the window.
import { useEffect, useRef } from "react";
import { createPainter } from "./gl.ts";
import { BALLS, SHAPES, type ShapeName } from "./shapes.ts";
import { centre, createSim, type Rect, step } from "./sim.ts";

const SIZE = 260;

export type WispProps = {
  shape: ShapeName;
  /** Where it is working, in window pixels, or null when the work is nowhere in particular. Asked every frame. */
  goal: () => Rect | null;
  /** Where it rests. */
  home: () => { x: number; y: number };
  colours: readonly string[];
  dark: boolean;
  seed?: number;
};

export function Wisp({ shape, goal, home, colours, dark, seed = 1 }: WispProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // The loop reads the newest props without restarting, so a change of shape pours instead of popping.
  const live = useRef({ shape, goal, home });
  live.current = { shape, goal, home };
  const look = useRef({ colours, dark });
  look.current = { colours, dark };
  const painter = useRef<ReturnType<typeof createPainter>>(null);

  useEffect(() => { painter.current?.setColours(colours, dark); }, [colours, dark]);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const px = Math.min(2, window.devicePixelRatio || 1);
    el.width = el.height = Math.round(SIZE * px);
    const paint = createPainter(el, px);
    if (!paint) { el.style.display = "none"; return; }
    el.style.display = "";
    const lost = () => { el.style.display = "none"; };
    el.addEventListener("webglcontextlost", lost);
    painter.current = paint;
    paint.setColours(look.current.colours, look.current.dark);
    const start = live.current.home();
    const sim = createSim(start.x, start.y, seed);
    const balls = new Float32Array(BALLS * 3);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = (now - last) / 1000;
      last = now;
      if (document.hidden) return;
      const { shape: name, goal: g, home: h } = live.current;
      step(sim, dt, SHAPES[name], g(), h(), still);
      const c = centre(sim);
      const left = Math.round(c.x - SIZE / 2), top = Math.round(c.y - SIZE / 2);
      el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      for (let i = 0; i < BALLS; i++) {
        balls[i * 3] = (sim.x[i]! - left) * px;
        balls[i * 3 + 1] = (sim.y[i]! - top) * px;
        balls[i * 3 + 2] = sim.r[i]! * px;
      }
      paint.draw(balls, sim.t);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); el.removeEventListener("webglcontextlost", lost); paint.dispose(); painter.current = null; };
  }, [seed]);

  return <canvas ref={canvas} className="wisp" style={{ width: SIZE, height: SIZE }} aria-hidden />;
}
