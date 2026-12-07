// The small lit orbs beside each line of setup (plan/48-onboarding.md): a sign drawn as a tube of light on a ball
// of night sky, by one fragment shader on one hidden WebGL canvas. Each orb on the page is a 2D canvas the shared
// one is copied into, so a dozen of them cost one context. Nothing here is a flat picture.
import { PALETTES } from "./palette.ts";

/** The colours the signs are drawn in: Opal's, blue until the owner picks another accent. */
export let PALETTE: readonly string[] = PALETTES.blue;

type Seg = [number, number, number, number];
/** Part of an ellipse as straight pieces. Angles in turns, from the right, anticlockwise. */
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n: number): Seg[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (from + ((to - from) * i) / n) * Math.PI * 2, b = (from + ((to - from) * (i + 1)) / n) * Math.PI * 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, cx + Math.cos(b) * rx, cy + Math.sin(b) * ry] as Seg;
  });
const box = (x: number, y: number, r: number): Seg[] => [[x - r, y - r, x + r, y - r], [x + r, y - r, x + r, y + r], [x + r, y + r, x - r, y + r], [x - r, y + r, x - r, y - r]];

/** Each sign, as strokes in a box from -1 to 1 with y up. At most 24. */
const GLYPHS = {
  bead: [],
  terminal: [[-0.52, 0.36, -0.08, 0], [-0.08, 0, -0.52, -0.36], [0.08, -0.38, 0.54, -0.38]],
  person: [...arc(0, 0.3, 0.26, 0.26, 0, 1, 10), ...arc(0, -0.58, 0.52, 0.5, 0, 0.5, 8)],
  spark: [[0, 0.62, 0, -0.62], [-0.62, 0, 0.62, 0], [-0.26, 0.26, 0.26, -0.26], [-0.26, -0.26, 0.26, 0.26]],
  mic: [...arc(0, 0.22, 0.17, 0.36, 0, 1, 10), ...arc(0, 0.12, 0.38, 0.42, 0.5, 1, 7), [0, -0.3, 0, -0.58], [-0.22, -0.58, 0.22, -0.58]],
  download: [[0, 0.58, 0, -0.14], [-0.3, 0.14, 0, -0.16], [0.3, 0.14, 0, -0.16], [-0.52, -0.52, 0.52, -0.52]],
  wave: [[-0.56, 0.12, -0.56, -0.12], [-0.28, 0.36, -0.28, -0.36], [0, 0.58, 0, -0.58], [0.28, 0.3, 0.28, -0.3], [0.56, 0.14, 0.56, -0.14]],
  key: [...arc(-0.32, 0, 0.24, 0.24, 0, 1, 10), [-0.08, 0, 0.6, 0], [0.34, 0, 0.34, -0.24], [0.56, 0, 0.56, -0.2]],
  cloud: [[-0.4, -0.32, 0.42, -0.32], ...arc(-0.4, -0.1, 0.22, 0.22, 0.25, 0.75, 4), ...arc(-0.12, 0.08, 0.3, 0.32, 0.08, 0.46, 5), ...arc(0.26, 0, 0.2, 0.2, 0.02, 0.3, 3), ...arc(0.42, -0.12, 0.2, 0.2, -0.25, 0.18, 4)],
  chat: [...arc(0, 0.1, 0.58, 0.44, -0.18, 0.68, 13), [-0.47, -0.16, -0.5, -0.56], [-0.5, -0.56, -0.1, -0.33], [-0.1, -0.33, 0.35, -0.25]],
  apps: [...box(-0.3, 0.3, 0.16), ...box(0.3, 0.3, 0.16), ...box(-0.3, -0.3, 0.16), ...box(0.3, -0.3, 0.16)],
  card: [[-0.42, 0.42, 0.42, 0.42], ...arc(0.42, 0.24, 0.18, 0.18, 0, 0.25, 2), [0.6, 0.24, 0.6, -0.24], ...arc(0.42, -0.24, 0.18, 0.18, -0.25, 0, 2), [0.42, -0.42, -0.42, -0.42], ...arc(-0.42, -0.24, 0.18, 0.18, 0.5, 0.75, 2), [-0.6, -0.24, -0.6, 0.24], ...arc(-0.42, 0.24, 0.18, 0.18, 0.25, 0.5, 2), [-0.6, 0.12, 0.6, 0.12], [-0.34, -0.17, -0.04, -0.17]],
  check: [[-0.44, -0.02, -0.12, -0.34], [-0.12, -0.34, 0.48, 0.36]],
  plus: [[0, 0.6, 0, -0.6], [-0.6, 0, 0.6, 0]],
  minus: [[-0.6, 0, 0.6, 0]],
  back: [[0.5, 0, -0.46, 0], [-0.46, 0, -0.1, 0.34], [-0.46, 0, -0.1, -0.34]],
} satisfies Record<string, Seg[]>;

export type GlyphName = keyof typeof GLYPHS;
/** Waiting its turn, the one to do now, done, or it did not work. */
export type GlyphState = "idle" | "active" | "done" | "failed";

const MAX = 24;
const SIZE = 128;

const VERT = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = p; gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform vec4 uSeg[${MAX}];
uniform int uCount;
uniform float uTime, uActive, uDone, uFail;
uniform vec3 uOwn, uViolet, uBlue, uPink;
float hash(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
float seg(vec2 q, vec4 s) { vec2 a = q - s.xy, b = s.zw - s.xy; return length(a - b * clamp(dot(a, b) / max(dot(b, b), 1e-5), 0.0, 1.0)); }
void main() {
  const float R = 0.78;
  float r = length(uv) / R;
  float lit = max(max(uActive, uDone), uFail);
  float beat = 0.5 + 0.5 * sin(uTime * 2.6);
  // The ball: a normal from where on the disc this is.
  float z = sqrt(max(1.0 - r * r, 0.0));
  vec3 n = vec3(uv / R, z);
  float sun = clamp(dot(n, normalize(vec3(-0.45, 0.6, 0.66))), 0.0, 1.0);
  float edge = pow(1.0 - z, 2.4);
  // Night sky inside: deep blue to violet, with a few stars that breathe.
  vec3 night = mix(vec3(0.03, 0.03, 0.16), mix(uOwn, uViolet, n.y * 0.5 + 0.5) * 0.42, 0.35 + 0.4 * sun);
  vec2 cell = floor(n.xy * 9.0 + 40.0), f = fract(n.xy * 9.0 + 40.0) - 0.5;
  float h = hash(cell);
  float star = step(0.8, h) * smoothstep(0.16, 0.0, length(f + (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.5)) * (0.55 + 0.45 * sin(uTime * (1.0 + h * 2.0) + h * 40.0));
  night += vec3(0.85, 0.88, 1.0) * star * (0.35 + 0.65 * lit);
  vec3 rim = mix(vec3(0.86, 0.84, 1.0), uPink * 1.25, uFail);
  night += rim * edge * (0.5 + 0.5 * lit);
  // Done, it is a pearl: pale, with Opal's colours running over it.
  float band = n.x * 1.6 + n.y * 2.3 + z * 1.2 + uTime * 0.25;
  vec3 sheen = mix(mix(uBlue, uPink, 0.5 + 0.5 * sin(band * 2.1)), mix(uOwn, uViolet, 0.5 + 0.5 * sin(band * 1.3 + 2.0)), 0.5 + 0.5 * sin(band + 1.0));
  vec3 pearl = mix(vec3(0.96, 0.95, 1.0), sheen, 0.22 + 0.5 * edge) * (0.82 + 0.26 * sun) + pow(sun, 14.0) * 0.5;
  vec3 ball = mix(night * mix(0.7, 1.0, lit), pearl, uDone);
  // The sign: a round tube, lit from the same side.
  vec2 g = uv / (R * 0.64);
  float d = 9.0;
  for (int i = 0; i < ${MAX}; i++) { if (i >= uCount) break; d = min(d, seg(g, uSeg[i])); }
  const float W = 0.105;
  float tube = smoothstep(W, W - 0.045, d);
  float dome = sqrt(max(1.0 - (d / W) * (d / W), 0.0));
  vec3 ink = mix(mix(vec3(0.95, 0.93, 1.0), uPink * 1.3 + 0.25, uFail), uOwn * 0.5 + vec3(0.03, 0.0, 0.2), uDone) * (0.7 + 0.3 * dome);
  float glow = exp(-d * 5.5) * (1.0 - uDone) * (0.14 + uActive * (0.3 + 0.3 * beat));
  ball += mix(uBlue, uViolet, 0.5) * 1.4 * glow;
  ball = mix(ball, ink, tube * mix(0.55, 1.0, lit));
  // The light it throws on the page around it.
  float disc = smoothstep(1.0, 0.965, r);
  float out_ = exp(-max(r - 1.0, 0.0) * 7.0) * (1.0 - disc);
  vec3 haloColour = mix(mix(mix(uOwn, uViolet, 0.5), vec3(0.9, 0.88, 1.0), uDone), uPink, uFail);
  float halo = out_ * (uActive * (0.4 + 0.35 * beat) + uDone * 0.32 + uFail * 0.4);
  o = vec4(ball * disc + haloColour * halo, disc + halo);
}`;

type Watched = { read: () => { glyph: GlyphName; state: GlyphState }; mix: [number, number, number]; ctx: CanvasRenderingContext2D; painted?: boolean };

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
const still = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

let painter: { draw(w: Watched, t: number): void } | null | undefined;
const watched = new Map<HTMLCanvasElement, Watched>();
let frame = 0;

function shader(): typeof painter {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    gl.attachShader(program, s);
  }
  gl.bindAttribLocation(program, 0, "p");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const flat = new Float32Array(MAX * 4);
  return {
    draw(w, t) {
      const strokes: Seg[] = GLYPHS[w.read().glyph];
      flat.fill(0);
      strokes.slice(0, MAX).forEach((s, i) => flat.set(s, i * 4));
      gl.uniform4fv(at("uSeg"), flat);
      gl.uniform1i(at("uCount"), Math.min(strokes.length, MAX));
      (["uOwn", "uViolet", "uBlue", "uPink"] as const).forEach((name, i) => gl.uniform3fv(at(name), rgb(PALETTE[i]!)));
      gl.uniform1f(at("uTime"), t);
      gl.uniform1f(at("uActive"), w.mix[0]);
      gl.uniform1f(at("uDone"), w.mix[1]);
      gl.uniform1f(at("uFail"), w.mix[2]);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const { canvas: to } = w.ctx;
      w.ctx.clearRect(0, 0, to.width, to.height);
      w.ctx.drawImage(canvas, 0, 0, to.width, to.height);
    },
  };
}

/** A sign that is neither changing nor the one to do now is painted on one frame in this many. */
const REST = 4;
let turn = 0;

function tick(ms: number): void {
  frame = watched.size ? requestAnimationFrame(tick) : 0;
  const quiet = still();
  let n = turn++;
  for (const w of watched.values()) {
    const { state } = w.read();
    const want = [state === "active" ? 1 : 0, state === "done" ? 1 : 0, state === "failed" ? 1 : 0];
    const settled = w.painted && want.every((v, i) => Math.abs(v - w.mix[i]!) < 0.004);
    if (settled && (quiet || (state !== "active" && n++ % REST !== 0))) continue;
    w.mix = w.mix.map((v, i) => (quiet ? want[i]! : v + (want[i]! - v) * 0.12)) as Watched["mix"];
    painter!.draw(w, quiet ? 1.2 : ms / 1000);
    w.painted = true;
  }
}

/** The signs are drawn in these colours from now on, every one painted again. */
export function tintGlyphs(palette: readonly string[]): void {
  PALETTE = palette;
  for (const w of watched.values()) w.painted = false;
}

/** Keeps this canvas showing the sign and state `read` gives, until the returned function is called. */
export function paintGlyph(canvas: HTMLCanvasElement, read: Watched["read"]): () => void {
  if (painter === undefined) painter = shader();
  const ctx = canvas.getContext("2d");
  if (!painter || !ctx) return () => undefined;
  watched.set(canvas, { read, mix: [0, 0, 0], ctx });
  if (!frame) frame = requestAnimationFrame(tick);
  return () => { watched.delete(canvas); };
}
