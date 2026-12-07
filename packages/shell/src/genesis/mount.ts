// Runs the scene behind setup (plan/48-onboarding.md) on a canvas: the renderer, the glow, the view's path and
// the one number, 0 to 4, that everything follows. Plain three.js, with no React in it.
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { hash, length, mix, pass, renderOutput, screenCoordinate, screenUV, smoothstep, uniform, vec2, vec3, vec4 } from "three/tsl";
import { NeutralToneMapping, PerspectiveCamera, RenderPipeline, SRGBColorSpace, Scene, WebGPURenderer } from "three/webgpu";
import { buildBody } from "./body.ts";
import { buildGiant } from "./giant.ts";
import { painter } from "./paint.ts";
import { buildPlanet } from "./planet.ts";
import { place } from "./rig.ts";
import { buildShapes } from "./shapes.ts";
import type { Act } from "./acts.ts";
import { buildSky } from "./sky.ts";
import { buildStars } from "./stars.ts";

export type GenesisOptions = {
  /** Opal's four colours: its own, violet, blue, pink. */
  palette: readonly string[];
  /** Cut from one moment to the next and keep nearly still. */
  reduced?: boolean;
  /** Where to begin, 0 to 4. */
  start?: number;
  forceWebGL?: boolean;
  /** How many stars at most. The scene draws fewer by itself when frames run slow. */
  stars?: number;
};

export type Genesis = {
  /** How far along setup is: 0 loose stars, 1 the galaxy, 2 the pearl, 3 Opal, 4 the giant. `now` cuts there. */
  set(s: number, now?: boolean): void;
  /** How loud the voice is, 0 to 1. */
  level(v: number): void;
  /** Moves the subject sideways, and up, by this many pixels of the page, to stand clear of a panel. */
  shift(px: number, up?: number): void;
  /** Opal acts something out once, in its own glass, and is the ball again. Only while the scene rests at Opal, and never with reduced motion. `at` holds it that many seconds in, for checks. */
  show(what: Act, at?: number): void;
  /** Opal's four colours changed: the scene turns to them over about a second, or at once with reduced motion. */
  paint(palette: readonly string[]): void;
  /** Opal's light fills the view. Resolves when all is white. */
  finish(): Promise<void>;
  dispose(): void;
  /** What is being drawn, for checks. */
  info(): { webgpu: boolean; stars: number; giant: number; s: number; ms: number; act: Act | null };
};

const smooth = (a: number, b: number, x: number): number => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

export async function mountGenesis(canvas: HTMLCanvasElement, options: GenesisOptions): Promise<Genesis> {
  const renderer = new WebGPURenderer({ canvas, antialias: false, powerPreference: "high-performance", forceWebGL: options.forceWebGL ?? false });
  await renderer.init();
  const webgpu = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
  const reduced = options.reduced === true;
  const [own = "#5c6cf7", violet = "#a35cf6", blue = "#42b6f5", pink = "#f65cc4"] = options.palette;

  const full = Math.min(options.stars ?? Infinity, webgpu ? 1_000_000 : 300_000);
  const scene = new Scene();
  const camera = new PerspectiveCamera(42, 1, 0.1, 800);
  const sky = buildSky([own, violet, blue, pink]);
  const stars = buildStars(full, { core: "#fff1d9", mid: pink, edge: own, far: "#b9ccff" });
  const planet = buildPlanet([own, violet, blue, pink]);
  const giant = buildGiant(webgpu ? 640_000 : 220_000, { deep: own, body: violet, warm: pink, rim: "#ffd6f0" });
  const body = buildBody({ own, violet, blue, pink, rim: "#e9e4ff" });
  // Opal's light is drawn over the giant's skin, and the stars over both.
  planet.halo.renderOrder = 1.8;
  const shapes = buildShapes(planet.u);
  const [cOwn, cViolet, cBlue, cPink] = planet.u.col;
  const colours = painter([
    [sky.u.a, 1], [sky.u.b, 3], [stars.u.mid, 3], [stars.u.edge, 0],
    [cOwn!, 0], [cViolet!, 1], [cBlue!, 2], [cPink!, 3],
    [giant.u.deep, 0], [giant.u.body, 1], [giant.u.warm, 3],
    [body.u.own, 0], [body.u.violet, 1], [body.u.blue, 2], [body.u.pink, 3],
  ]);
  scene.add(sky.mesh, planet.ball, shapes.sprite, body.mesh, planet.halo, stars.sprite, giant.sprite);

  const white = uniform(0);
  const tick = uniform(0);
  const shot = pass(scene, camera);
  const colour = shot.getTextureNode("output");
  const lit = colour.add(bloom(colour, 0.4, 0.55, 0.82));
  const seen = renderOutput(lit, NeutralToneMapping, SRGBColorSpace);
  const from = screenUV.sub(0.5);
  const dim = smoothstep(0.42, 1.05, length(from.mul(vec2(1.25, 1.5))));
  // Grain from each pixel's own number, new every frame: no pattern to find in it.
  const grain = hash(screenCoordinate.x.toUint().add(screenCoordinate.y.toUint().mul(4096)).add(tick.toUint().mul(16777259))).sub(0.5).mul(0.03);
  const framed = mix(seen.rgb, seen.rgb.mul(vec3(0.3, 0.24, 0.55)), dim.mul(0.55)).add(grain);
  const pipeline = new RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  pipeline.outputNode = vec4(mix(framed, vec3(1, 1, 1), white), 1);

  let target = options.start ?? 0, s = target, speed = 0;
  let level = 0, levelTo = 0;
  let shiftTo = 0, shift = 0, liftTo = 0, lift = 0;
  let width = 0, height = 0;
  const nudge: [number, number] = [0, 0], nudgeTo: [number, number] = [0, 0];
  let ending: { at: number; done: () => void } | null = null;
  let count = full;
  let slow = 0, frames = 0, ms = 16;
  let calm = 0, roof = full, climbed = false;
  let gone = false;

  const size = (): void => {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    if (w === width && h === height) return;
    width = w; height = h;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const onPointer = (e: PointerEvent): void => { nudgeTo[0] = (e.clientX / window.innerWidth) * 2 - 1; nudgeTo[1] = (e.clientY / window.innerHeight) * 2 - 1; };
  if (!reduced) window.addEventListener("pointermove", onPointer, { passive: true });

  let last = performance.now();
  const start = last;
  const frame = (): void => {
    if (gone) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    size();
    const t = ((now - start) / 1000) * (reduced ? 0.25 : 1);

    // The scene's number follows its target the way a hand moves something heavy: no start and no stop to see.
    if (reduced) s = target;
    else {
      const omega = 2 / 0.95, x = omega * dt, decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
      const change = s - target, temp = (speed + omega * change) * dt;
      speed = (speed - omega * temp) * decay;
      s = target + (change + temp) * decay;
    }
    const ease = 1 - Math.exp(-dt * 4);
    level += (levelTo - level) * (1 - Math.exp(-dt * 12));
    shift += (shiftTo - shift) * ease;
    lift += (liftTo - lift) * ease;
    nudge[0] += (nudgeTo[0] - nudge[0]) * ease;
    nudge[1] += (nudgeTo[1] - nudge[1]) * ease;
    colours.step(dt);

    place(camera, s, nudge);
    if (Math.abs(shift) > 0.5 || Math.abs(lift) > 0.5) camera.setViewOffset(width, height, -shift, lift, width, height);
    else if (camera.view?.enabled) camera.clearViewOffset();
    sky.mesh.position.copy(camera.position);
    const px = (2 * Math.tan((camera.fov * Math.PI) / 360)) / height;

    const born = smooth(1.2, 1.95, s), opal = smooth(2.1, 3, s);
    stars.u.s.value = s; stars.u.t.value = t; stars.u.px.value = px;
    // What Opal acts out stands in the ball's place, and only once the scene has come to rest at Opal.
    // How much of the view is free round Opal's middle, to the side and above, in balls' radii: the shapes keep inside it.
    const room = Math.min(width / 2 - Math.abs(shift), height / 2 - lift) * px * Math.sqrt(camera.position.lengthSq() - 1);
    const acting = shapes.step(Math.abs(s - 3) < 0.03 || target !== 3 ? dt : 0, target === 3, camera, room);
    planet.halo.visible = born > 0.001;
    planet.ball.visible = planet.halo.visible && !acting;
    planet.ball.scale.setScalar(Math.max(0.001, born));
    planet.ball.rotation.y = t * 0.06;
    planet.halo.scale.setScalar(6.8 * Math.max(0.001, born));
    planet.u.t.value = t; planet.u.opal.value = opal; planet.u.cool.value = smooth(1.5, 2, s); planet.u.level.value = level;
    planet.u.halo.value = born * (0.13 + 0.29 * opal); planet.u.away.value = shapes.away();
    const show = smooth(3.05, 3.9, s);
    // The giant is made in the time the frames leave over, long before it is seen.
    if (s > 2 || frames > 30) { const spare = s > 3 ? 12 : 5; if (body.prepare(spare)) giant.prepare(spare); }
    const whole = body.ready() && giant.sprite.count > 0;
    body.mesh.visible = giant.sprite.visible = show > 0.001 && whole;
    giant.u.show.value = show; giant.u.t.value = t; giant.u.px.value = px;
    body.u.show.value = show; body.u.t.value = t; body.u.glow.value = 1 + level * 0.6;
    sky.u.t.value = t; sky.u.lift.value = smooth(0.2, 1, s) - smooth(1.2, 2, s) * 0.6 + show * 0.5;
    tick.value = frames % 4096;
    if (ending) {
      const k = Math.min(1, (now - ending.at) / 1100);
      white.value = k * k * (3 - 2 * k);
      if (k >= 1) { ending.done(); ending = null; }
    }
    pipeline.render();

    // Too slow: draw fewer stars, each a little brighter, and look again later.
    frames++;
    ms += (dt * 1000 - ms) * 0.05;
    if (frames > 40 && dt > 0.024) slow++;
    if (frames % 90 === 0) {
      // A slow stretch that passes (the page loading, a terminal opening) gives the stars back; one that returns does not.
      if (slow > 45 && count > 120_000) { count = Math.floor(count * 0.6); if (climbed) roof = count; climbed = false; calm = 0; }
      else if (slow < 5 && count < roof && ++calm >= 4) { count = Math.min(roof, Math.ceil(count / 0.6)); climbed = true; calm = 0; }
      else if (slow >= 5) calm = 0;
      stars.sprite.count = count; stars.u.gain.value = Math.min(2.2, (full / count) ** 0.6);
      slow = 0;
    }
  };
  size();
  void renderer.setAnimationLoop(frame);

  return {
    set(next, now) { target = Math.min(4, Math.max(0, next)); if (now) { s = target; speed = 0; } },
    level(v) { levelTo = Math.min(1, Math.max(0, v)); },
    shift(px, up = 0) { shiftTo = px; liftTo = up; },
    paint(palette) { colours.set(palette, reduced); },
    show(what, at) { if (!reduced && target === 3) shapes.play(what, at); },
    finish() { return new Promise((done) => { if (reduced) { white.value = 1; done(); } else ending = { at: performance.now(), done }; }); },
    dispose() {
      gone = true;
      window.removeEventListener("pointermove", onPointer);
      void renderer.setAnimationLoop(null);
      pipeline.dispose();
      for (const m of [stars.material, giant.material, planet.material, shapes.material, body.material]) m.dispose();
      body.geometry.dispose();
      renderer.dispose();
    },
    info: () => ({ webgpu, stars: count, giant: body.ready() ? giant.sprite.count : 0, s, ms, act: shapes.showing() }),
  };
}
