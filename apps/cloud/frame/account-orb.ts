// One idle studio orb for the lifetime of the page, including registration and linking.
import { createOrbPainter, type OrbLook } from "../../web/src/orb/gl.ts";
import { glowPalette, studioAccent } from "../../web/src/views/studio-colours.ts";
import { BALLS } from "../../web/src/wisp/shapes.ts";
import { isDark, watchAppearance } from "./appearance.ts";

export function showAccountOrb(): void {
  const orb = document.querySelector<HTMLCanvasElement>(".account-orb canvas");
  const mark = document.querySelector<HTMLCanvasElement>(".account-mark canvas");
  if (!orb || !mark) return;
  let painter = createOrbPainter(orb);
  if (!painter) return;
  const copy = mark.getContext("2d");
  const look: OrbLook = { listen: 0, talk: 0, work: 0, level: 0, form: 0, nod: 0, squeeze: 0, lean: [0, 0] };
  const points = new Float32Array(BALLS * 3);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0, last = 0, time = 0;
  let x = 0, y = 0;

  const draw = (now: number) => {
    frame = 0;
    if (!painter || document.hidden) return;
    const still = motion.matches;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (!still) time += dt;
    const follow = 1 - Math.exp(-dt * 5.5);
    look.lean[0] = still ? 0 : look.lean[0] + (x - look.lean[0]) * follow;
    look.lean[1] = still ? 0 : look.lean[1] + (y - look.lean[1]) * follow;
    painter.draw(still ? 0 : time, still ? 0.6 : time * 0.55, look, points);
    // Copy the frame before WebGL clears its drawing buffer.
    copy?.drawImage(orb, 0, 0, mark.width, mark.height);
    if (!still) frame = requestAnimationFrame(draw);
  };

  const refresh = () => {
    cancelAnimationFrame(frame);
    last = 0;
    if (document.hidden || !painter) return;
    const scale = Math.min(devicePixelRatio, 2);
    for (const canvas of [orb, mark]) {
      const size = Math.round(canvas.clientWidth * scale);
      if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    }
    if (copy) copy.globalCompositeOperation = "copy";
    look.px = orb.parentElement!.clientWidth;
    draw(performance.now());
    orb.parentElement!.dataset.lit = "";
    if (copy) mark.parentElement!.dataset.lit = "";
  };

  orb.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    cancelAnimationFrame(frame);
    painter = null;
    delete orb.parentElement!.dataset.lit;
    delete mark.parentElement!.dataset.lit;
    copy?.clearRect(0, 0, mark.width, mark.height);
  });
  orb.addEventListener("webglcontextrestored", () => {
    painter = createOrbPainter(orb);
    relight();
  });
  addEventListener("pointermove", (event) => {
    if (motion.matches || event.pointerType === "touch") return;
    const rect = orb.getBoundingClientRect();
    const dx = event.clientX - rect.left - rect.width / 2;
    const dy = rect.top + rect.height / 2 - event.clientY;
    const pull = 1 / (Math.hypot(dx, dy) + rect.width * 0.35);
    x = dx * pull;
    y = dy * pull;
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { x = y = 0; });
  motion.addEventListener("change", refresh);
  document.addEventListener("visibilitychange", refresh);
  addEventListener("resize", refresh);
  function relight() {
    painter?.setColours(glowPalette(studioAccent()), isDark());
    refresh();
  }
  watchAppearance(relight);
}
