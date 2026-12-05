// A small entry point so Opal's glass is already moving while the world bundle arrives.
import { createOrbPainter, type OrbLook } from "../../web/src/orb/gl.ts";
import { BALLS } from "../../web/src/wisp/shapes.ts";
import { watchAppearance } from "../frame/appearance.ts";

function light(canvas: HTMLCanvasElement): () => void {
  const size = canvas.clientWidth;
  canvas.width = canvas.height = Math.round(size * Math.min(devicePixelRatio, 2));
  const painter = createOrbPainter(canvas);
  if (!painter) {
    canvas.dataset.fallback = "";
    return () => {};
  }
  const look: OrbLook = { work: 0.8, listen: 0, talk: 0, level: 0, form: 0, nod: 0, squeeze: 0, lean: [0, 0], px: size * 0.56 };
  const points = new Float32Array(BALLS * 3);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const began = performance.now();
  let frame = 0;
  const draw = () => {
    cancelAnimationFrame(frame);
    const t = motion.matches ? 0 : (performance.now() - began) / 1000;
    painter.draw(t, t * 2.2, look, points);
    if (!motion.matches) frame = requestAnimationFrame(draw);
  };
  const unwatch = watchAppearance((dark) => {
    painter.setColours(dark ? ["#70caff", "#ae8aff", "#fa9edb", "#65e6c4"] : ["#506ad8", "#9262be", "#ea8faa", "#41b6ba"], dark);
    draw();
  });
  motion.addEventListener("change", draw);
  return () => {
    cancelAnimationFrame(frame);
    unwatch();
    motion.removeEventListener("change", draw);
    painter.dispose();
    canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
  };
}

const loader = document.querySelector<HTMLElement>(".loader")!;
const visit = new URL(location.href);
const stop = light(loader.querySelector("canvas")!);
async function openWorld() {
  try {
    const { start } = await import("./main.ts");
    await start();
    loader.remove();
    delete document.body.dataset.loading;
    const ui = document.getElementById("ui")!;
    ui.inert = false;
    ui.querySelector<HTMLInputElement>(".guest-field")?.focus({ preventScroll: true });
  } catch (error) {
    loader.removeAttribute("aria-label");
    const message = document.createElement("span");
    message.textContent = error instanceof Error ? error.message : "World unavailable";
    const retry = document.createElement("button");
    retry.className = "btn";
    retry.textContent = "Try again";
    retry.onclick = () => {
      if (visit.searchParams.has("appearance")) visit.searchParams.set("appearance", document.documentElement.dataset.eggMode!);
      history.replaceState(null, "", visit);
      location.reload();
    };
    loader.replaceChildren(message, retry);
  } finally {
    stop();
  }
}
void openWorld();
