// The face of a panel on the HTML-in-Canvas path: the live element, drawn on a surface that is alive.
// It is lit by the room's key light and by the pointer, shaded in the egg's colour rather than grey, edged with
// a rim that catches the light, and it flexes like a soft sheet while it travels. At rest it is exactly flat and
// the content is 1:1 with the screen, so text stays as sharp as a flat page and clicks land where they should.
import { Fn, abs, clamp, cos, dot, exp, float, fwidth, length, max, min, mix, normalize, positionLocal, pow, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from "three/tsl";
import { Color, DoubleSide, MeshBasicNodeMaterial, Vector2, Vector3 } from "three/webgpu";
import type { Node } from "three/webgpu";
import { PANEL_RADIUS } from "../engine/constants.ts";
import type { ElementTexture } from "./elementTexture.ts";
import { ROOM_COLORS } from "./Studio.tsx";

/** How far, in CSS px, a panel bows at full travel speed. */
const FLEX_PX = 54;
/** How much the surface reads as a soft pillow when it is lit. Shading only: the geometry stays flat. */
const PILLOW = 0.3;
/** Radius in CSS px of the pool of light under the pointer. */
const POOL_PX = 210;
/** Samples for an out-of-focus panel. */
const BLUR_TAPS = 24;

export function faceMaterial(source: ElementTexture) {
  const size = uniform(new Vector2(1, 1));
  const opacity = uniform(1);
  const dim = uniform(0);
  const room = uniform(new Color(ROOM_COLORS.light.room));
  const edge = uniform(new Color("#ffffff"));
  const accent = uniform(new Color("#4466dd"));
  /** World units per CSS px, so a height in px becomes a distance in the room. */
  const unit = uniform(0.001);
  /** 0 at rest, toward 1 at full travel speed. */
  const flex = uniform(0);
  /** Which way the panel is moving, in its own axes. */
  const bend = uniform(new Vector3(0, 0, 0));
  const clock = uniform(0);
  /** The camera and the key light, in the panel's own axes. The eye is in CSS px. */
  const eye = uniform(new Vector3(0, 0, 1400));
  const light = uniform(new Vector3(-0.25, 0.85, 0.46));
  /** The pointer on the panel, in CSS px from its centre, and how present it is. */
  const pointer = uniform(new Vector2(0, 0));
  const pointerOn = uniform(0);
  /** How strongly the surface is tinted in its shade. Lower in the dark room. */
  const shade = uniform(0.035);
  /** How much of the spectrum the far edge carries. Less at night, where it would glow like neon. */
  const spectral = uniform(0.62);

  /** The sheet's height in CSS px at a point: it bows away from its travel, its edges trail, and a ripple runs through. */
  const height = Fn(([p]: [Node]) => {
    const n = (p as never as ReturnType<typeof vec2>).div(size.mul(0.5));
    const r2 = dot(n, n);
    const bow = r2.oneMinus().mul(bend.z);
    const trail = dot(n, bend.xy).mul(r2).negate();
    const ripple = sin(dot(n, bend.xy.add(vec2(0.31, 0.17))).mul(4.6).sub(clock.mul(9))).mul(r2).mul(0.22);
    return flex.mul(FLEX_PX).mul(bow.add(trail).add(ripple));
  });

  // Vertices: flat at rest, a soft sheet in motion.
  const local = positionLocal.xy.mul(size);
  const position = positionLocal.add(vec3(0, 0, height(local).mul(unit)));

  // Row 0 of the texture is the element's top edge, so v is flipped.
  // The texture is a whole number of device pixels; the element may not be. `fit` keeps texels 1:1.
  const fit = uniform(new Vector2(1, 1));
  const at = vec2(uv().x, uv().y.oneMinus());
  const map = texture(source.texture, at.mul(fit));
  // Out of focus: taps on a golden-angle disc, weighted toward the centre. At zero blur every tap is the centre.
  const blur = uniform(0);
  const reach = vec2(blur, blur).div(size);
  let sum: Node = map.rgb;
  let total = 1;
  for (let i = 1; i < BLUR_TAPS; i++) {
    const r = Math.sqrt(i / (BLUR_TAPS - 1));
    const a = i * 2.39996;
    const w = Math.exp(-2 * r * r);
    sum = (sum as never as ReturnType<typeof vec3>).add(map.sample(at.add(reach.mul(vec2(Math.cos(a) * r, Math.sin(a) * r))).mul(fit)).rgb.mul(w));
    total += w;
  }
  const focused = (sum as never as ReturnType<typeof vec3>).div(total);
  const p = uv().sub(0.5).mul(size);
  const q = abs(p).sub(size.mul(0.5).sub(PANEL_RADIUS));
  const d = length(max(q, 0)).add(min(max(q.x, q.y), 0)).sub(PANEL_RADIUS);
  const aa = max(fwidth(d), float(0.0001));
  const inside = smoothstep(aa.negate(), aa, d).oneMinus();
  const rim = smoothstep(float(-1.7), float(-0.35), d);

  // The surface normal: the slope of the sheet, plus a gentle pillow so light has something to play on.
  const e = float(3);
  const slope = vec2(
    height(p.add(vec2(e, 0))).sub(height(p.sub(vec2(e, 0)))),
    height(p.add(vec2(0, e))).sub(height(p.sub(vec2(0, e)))),
  ).div(e.mul(2));
  const nrm = p.div(size.mul(0.5));
  const normal = normalize(vec3(nrm.mul(PILLOW).sub(slope.mul(1.6)), 1));
  const toEye = normalize(eye.sub(vec3(p, 0)));
  const toLight = normalize(light);
  const half = normalize(toLight.add(toEye));
  const lit = clamp(dot(normal, toLight).mul(0.5).add(0.5), 0, 1);
  const glint = pow(max(dot(normal, half), 0), 48);
  // A slow breath in the light, so the surface is never dead still.
  const breath = sin(clock.mul(0.6).add(nrm.x.mul(1.7)).add(nrm.y)).mul(0.035);
  // The pointer is a light too: a pool of pure white follows it.
  const away = p.sub(pointer);
  const pool = exp(dot(away, away).negate().div(2 * POOL_PX * POOL_PX)).mul(pointerOn);
  const bright = clamp(smoothstep(float(0.34), float(0.74), lit.add(breath)).add(glint.mul(0.9)).add(pool), 0, 1);

  // Shade is colour, never grey: where the light falls off, the surface takes the egg's accent.
  const tinted = mix(vec3(1, 1, 1), accent, shade.add(flex.mul(0.22)));
  const surface = focused.mul(mix(tinted, vec3(1, 1, 1), bright)).add(accent.mul(glint).mul(flex).mul(0.35));

  // The rim is the edge of a sheet of glass. Toward the light it is a clean white highlight. Away from it the
  // edge splits the light into a thin run of spectrum, which drifts as the view moves. No outline is drawn.
  const out = normalize(nrm.add(vec2(0.0001, 0)));
  const facing = dot(normalize(vec3(out, 0.4)), toLight);
  const along = dot(out, vec2(0.62, -0.78)).mul(1.9).add(clock.mul(0.05)).add(toEye.x.mul(2.2));
  const spectrum = cos(vec3(0, 2.094, 4.188).add(along.mul(6.283))).mul(0.42).add(0.6);
  const rimColour = mix(spectrum, edge, smoothstep(float(-0.3), float(0.5), facing));
  const rimAmount = rim.mul(mix(spectral, float(0.9), smoothstep(float(-0.3), float(0.5), facing)));

  const material = new MeshBasicNodeMaterial({ transparent: true, side: DoubleSide });
  material.positionNode = position;
  material.colorNode = mix(mix(surface, rimColour, rimAmount), room, dim);
  material.opacityNode = inside.mul(opacity);
  material.fog = false;
  // Pixels outside the rounded corners are dropped, so they never hide the coloured shadow behind them.
  material.alphaTest = 0.02;
  return { material, map, size, fit, opacity, dim, blur, room, edge, accent, unit, flex, bend, clock, eye, light, pointer, pointerOn, shade, spectral };
}

export type Face = ReturnType<typeof faceMaterial>;
