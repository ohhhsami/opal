// One hatchling's cursor on screen: a small canvas that follows its balls around the window.
import { useEffect, useRef } from "react";
import { createPainter } from "./gl.ts";
import type { WispPet } from "./pets.ts";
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
  /** The creature it is at rest. Without one it rests as a loose pool. */
  pet?: WispPet | null;
  /** How large it is at rest, of its full size: it shares its resting place with others (cluster.ts). At work it is whole. */
  small?: number;
  /** It is seen only where it works: at rest it is not drawn. */
  atWorkOnly?: boolean;
  /** It has something for you and waits to be turned to. */
  calling?: boolean;
};

export function Wisp({ shape, goal, home, small = 1, colours, dark, seed = 1, pet = null, calling = false, atWorkOnly = false }: WispProps) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // The loop reads the newest props without restarting, so a change of shape pours instead of popping.
  const live = useRef({ shape, goal, home, pet, small });
  live.current = { shape, goal, home, pet, small };
  const look = useRef({ colours, dark });
  look.current = { colours, dark };
  const painter = useRef<ReturnType<typeof createPainter>>(null);

  useEffect(() => { painter.current?.setColours(colours, dark); }, [colours, dark]);
  useEffect(() => { painter.current?.setLook(pet?.look ?? null); }, [pet]);

  useEffect(() => {
    const el = canvas.current;
    const host = root.current;
    if (!el || !host) return;
    const px = Math.min(2, window.devicePixelRatio || 1);
    el.width = el.height = Math.round(SIZE * px);
    const paint = createPainter(el, px);
    if (!paint) { host.style.display = "none"; return; }
    host.style.display = "";
    const lost = () => { host.style.display = "none"; };
    el.addEventListener("webglcontextlost", lost);
    painter.current = paint;
    paint.setColours(look.current.colours, look.current.dark);
    paint.setLook(live.current.pet?.look ?? null);
    const start = live.current.home();
    const sim = createSim(start.x, start.y, seed);
    const balls = new Float32Array(BALLS * 3);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let last = performance.now();
    let size = live.current.small, sized = "";
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = (now - last) / 1000;
      last = now;
      if (document.hidden) return;
      const { shape: name, goal: g, home: h, pet: creature, small: little } = live.current;
      const place = g();
      host.dataset.pointing = place && name !== "rest" ? "true" : "false";
      host.dataset.inMini = place?.dot ? "true" : "false";
      // On the small picture of another screen it is a dot, whatever it is doing there.
      step(sim, dt, place?.dot && name !== "rest" ? SHAPES.dot : name === "rest" && creature ? creature.shape : SHAPES[name], place, h(), still);
      const c = centre(sim);
      const left = Math.round(c.x - SIZE / 2), top = Math.round(c.y - SIZE / 2);
      host.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      // Small where it rests with others, whole where it works.
      size += ((place ? 1 : little) - size) * (still ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 8));
      const k = size.toFixed(3);
      if (k !== sized) { sized = k; el.style.transform = `scale(${k})`; host.style.setProperty("--wisp-k", k); }
      for (let i = 0; i < BALLS; i++) {
        balls[i * 3] = (sim.x[i]! - left) * px;
        balls[i * 3 + 1] = (sim.y[i]! - top) * px;
        balls[i * 3 + 2] = sim.r[i]! * px;
      }
      // It blinks, sometimes twice.
      const b = sim.t % 3.7;
      const lid = (x: number) => (x > 0 && x < 0.16 ? Math.abs(1 - x / 0.08) : 1);
      paint.draw(balls, sim.t, sim.pet, still ? 1 : Math.min(lid(b), Math.floor(sim.t / 3.7) % 3 === 0 ? lid(b - 0.3) : 1));
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); el.removeEventListener("webglcontextlost", lost); paint.dispose(); painter.current = null; };
  }, [seed]);

  return <div ref={root} className="wisp-root" data-at-work-only={atWorkOnly || undefined}>
    <canvas ref={canvas} className="wisp" aria-hidden style={{ width: SIZE, height: SIZE }} />
    {calling && <span className="wisp-call" aria-hidden />}
    <svg className="wisp-pointer" aria-hidden viewBox="0 0 18 22">
      <path d="M1 1v17l5-4 4 7 3-2-4-7 7-1L1 1Z" />
    </svg>
  </div>;
}
