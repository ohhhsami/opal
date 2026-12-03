// Draws the cursor's balls as one glowing body of liquid. A fragment shader adds up a soft field around every
// ball and draws where the field is strong, so balls that come close run together. The same field gives a
// surface to light: a highlight, a brighter core, and a halo of the body's own colour around it.
import { BALLS } from "./shapes.ts";

const VERT = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec3 uB[${BALLS}];
uniform vec3 uCol[3];
uniform vec4 uPaint[${BALLS}];
uniform float uPet;
uniform vec4 uFace;
uniform vec3 uEye;
uniform float uBlink;
uniform vec3 uSnout;
uniform vec3 uSnoutCol;
uniform float uBlush;
uniform float uCrisp;
uniform vec2 uRes;
uniform float uTime;
uniform float uDark;
uniform float uPx;
out vec4 o;

vec3 pal(float k) {
  k = fract(k) * 3.0;
  return k < 1.0 ? mix(uCol[0], uCol[1], k) : k < 2.0 ? mix(uCol[1], uCol[2], k - 1.0) : mix(uCol[2], uCol[0], k - 2.0);
}

// One eye of a creature's face: deep, with a glint, shutting when it blinks.
vec3 eye(vec3 lit, vec2 e, float aa, float k) {
  float d = length(vec2(e.x, e.y / (1.22 * max(uBlink, 0.1)))) - uEye.z;
  lit = mix(lit, vec3(0.16, 0.1, 0.24), smoothstep(aa, -aa, d) * k);
  float g = length(e - vec2(-0.3, -0.42) * uEye.z) - uEye.z * 0.34;
  return mix(lit, vec3(1.0), smoothstep(aa, -aa, g) * k * step(0.6, uBlink));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float cw = 0.0;
  float f = 0.0, halo = 0.0;
  vec2 g = vec2(0.0);
  vec3 cs = vec3(0.0), hc = vec3(0.0);
  // The field reaches only a little past each ball, so balls join with a tight crease and every shape keeps a
  // crisp outline; neighbours still run together as they pass. A creature's is tighter still, so each part keeps
  // its own form. The threshold follows, so a lone ball's edge stays where it is.
  float K = mix(4.0, 3.0, uPet);
  float T = pow(1.0 - 1.53 / K, 3.0);
  for (int i = 0; i < ${BALLS}; i++) {
    vec2 d = p - uB[i].xy;
    float r = uB[i].z;
    float R2 = r * r * K;
    float d2 = dot(d, d);
    // At rest each ball wears the creature's own colour. At work they all run back to the glow.
    vec3 ci = mix(pal(float(i) / ${BALLS}.0 + uTime * 0.06), uPaint[i].rgb, uPet);
    // A weight under zero is a colour laid over the rest: its own inside its edge, and none of it outside.
    float pa = uPaint[i].a;
    float wt = mix(1.0, abs(pa), uPet);
    // A field that ends: only neighbours merge, so a stroke stays a stroke and a ring stays open.
    if (d2 < R2) {
      float a = 1.0 - d2 / R2;
      float w = a * a * a;
      f += w;
      g += (-6.0 * a * a / R2) * d;
      // A fitted creature's colours meet at an edge and do not run into each other.
      float cwt = (uCrisp > 1.0 ? pow(w, mix(1.0, uCrisp, uPet)) : w) * wt;
      if (pa < 0.0) cwt = mix(w, -pa * (0.25 + w) * smoothstep(1.1, 0.9, sqrt(d2) / r), uPet);
      cs += cwt * ci;
      cw += cwt;
    }
    float hw = exp(-d2 / (r * r * 15.0));
    halo += hw;
    hc += hw * ci;
  }
  float slope = max(length(g), 1e-4);
  // Distance to the surface in pixels, for an edge one pixel soft at any size.
  float body = clamp((f - T) / slope / uPx * 0.8 + 0.5, 0.0, 1.0);
  vec3 col = cs / max(cw, 1e-4);
  float depth = clamp((f - T) / mix(0.9, 0.6, uPet), 0.0, 1.0);

  // Lit as soft matte felt, not glossy liquid: the surface bends only near its edge, so a body reads as one
  // form rather than a dome on every ball, and the highlight is broad and faint. Liquid keeps a little more.
  vec3 n = normalize(vec3(-g * mix(3.2, 2.2, uPet) * uPx * (1.0 - mix(0.6, 1.0, uPet) * depth), 1.0));
  vec3 L = normalize(vec3(-0.5, -0.62, 0.6));
  float diff = clamp(dot(n, L), 0.0, 1.0);
  float spec = pow(clamp(dot(n, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0, 1.0), mix(18.0, 10.0, uPet));
  vec3 lit = col * mix(0.84 + 0.26 * diff, 0.86 + 0.2 * diff, uPet);
  lit = mix(lit, vec3(1.0), depth * depth * mix(mix(0.08, 0.2, uDark), 0.0, uPet));
  lit += spec * mix(0.14, 0.06, uPet);
  // A thin brighter skin where the surface curves away.
  lit += col * pow(1.0 - depth, 4.0) * 0.08;

  // The face, drawn on the head: blush, a beak or a nose, and two eyes.
  float k = uFace.w;
  if (k > 0.01) {
    vec2 q = (p - uFace.xy) / uFace.z;
    float aa = 1.2 * uPx / uFace.z;
    for (int s = -1; s <= 1; s += 2) {
      float b = 1.0 - smoothstep(0.0, 0.3, length(q - vec2(float(s) * (uEye.x + 0.36), uEye.y + 0.32)));
      lit = mix(lit, vec3(1.0, 0.52, 0.64), b * 0.6 * k * uBlush);
    }
    // One with no beak or nose of its own is given none.
    if (uSnout.x > 0.0) {
      float sn = length((q - vec2(0.0, uSnout.z)) / uSnout.xy);
      float edge = aa / min(uSnout.x, uSnout.y);
      lit = mix(lit, uSnoutCol, smoothstep(1.0 + edge, 1.0 - edge, sn) * k);
    }
    lit = eye(lit, q - vec2(uEye.x, uEye.y), aa, k);
    lit = eye(lit, q - vec2(-uEye.x, uEye.y), aa, k);
  }

  vec3 glow = mix(hc / max(halo, 1e-4), vec3(1.0), 0.12);
  // A creature at rest glows less than liquid at work.
  float ga = (1.0 - exp(-halo * 0.8)) * mix(0.3, 0.62, uDark) * (1.0 - body) * mix(0.5, 0.12, uPet);
  vec3 rgb = lit * body + glow * ga;
  // By day the halo is a wash of colour. At night it is light, added to what is behind it.
  float alpha = body + ga * mix(1.0, 0.35, uDark);
  // A grain finer than one step of colour, so the faint halo fades without rings.
  float grain = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  o = vec4(rgb + grain, max(0.0, alpha + grain));
}`;

/**
 * A creature's look: a colour and a weight for each ball, where its eyes sit on its head, and its beak or nose
 * (none when its size is 0). `blush` is how pink its cheeks are, 1 when left out. `bare` is one with no face drawn on it.
 * `crisp` is how sharply one ball's colour gives way to the next, 1 when left out: soft, as liquid.
 */
export type Look = { paint: Float32Array; eye: readonly [number, number, number]; snout: readonly [number, number, number]; snoutColour: string; blush?: number; bare?: boolean; crisp?: number };
/** `pet` is how much of a creature it is, 0 to 1. `blink` is how open its eyes are. */
export type Painter = { draw(balls: Float32Array, time: number, pet?: number, blink?: number): void; setColours(hex: readonly string[], dark: boolean): void; setLook(look: Look | null): void; dispose(): void };

export const rgb = (hex: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? [parseInt(m[1]!, 16) / 255, parseInt(m[2]!, 16) / 255, parseInt(m[3]!, 16) / 255] : [0.35, 0.4, 0.95];
};

/** `balls` is x, y, radius for each ball, in the canvas's own device pixels. Returns null where WebGL2 is missing. */
export function createPainter(canvas: HTMLCanvasElement, px: number): Painter | null {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    return s;
  };
  const program = gl.createProgram()!;
  try {
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
  } catch (e) { console.warn("wisp:", e); return null; }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const u = (name: string) => gl.getUniformLocation(program, name);
  const uB = u("uB"), uCol = u("uCol"), uRes = u("uRes"), uTime = u("uTime"), uDark = u("uDark"), uPx = u("uPx");
  const uPaint = u("uPaint"), uPet = u("uPet"), uFace = u("uFace"), uEye = u("uEye"), uBlink = u("uBlink"), uSnout = u("uSnout"), uSnoutCol = u("uSnoutCol"), uBlush = u("uBlush"), uCrisp = u("uCrisp");
  let looks = false, faced = true;
  gl.uniform1f(uBlush, 1);
  gl.uniform1f(uCrisp, 1);
  gl.uniform1f(uPx, px);
  gl.uniform1f(uPet, 0);
  gl.uniform4f(uFace, 0, 0, 1, 0);
  gl.uniform3f(uEye, 0.4, 0, 0.15);
  gl.uniform3f(uSnout, 0.1, 0.1, 0.3);
  gl.clearColor(0, 0, 0, 0);
  return {
    draw(balls, time, pet = 0, blink = 1) {
      const k = looks ? pet : 0;
      gl.uniform1f(uPet, k);
      gl.uniform1f(uBlink, blink);
      // The face sits on the first ball, which is the head, and follows it. It shows once the creature has formed.
      gl.uniform4f(uFace, balls[0]!, balls[1]!, Math.max(1, balls[2]!), faced ? Math.max(0, k * 2.5 - 1.5) : 0);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform3fv(uB, balls);
      gl.uniform1f(uTime, time);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    setColours(hex, dark) {
      gl.uniform3fv(uCol, new Float32Array([0, 1, 2].flatMap((i) => rgb(hex[i % hex.length] ?? "#5566ff"))));
      gl.uniform1f(uDark, dark ? 1 : 0);
    },
    setLook(look) {
      looks = !!look;
      if (!look) return;
      gl.uniform4fv(uPaint, look.paint);
      gl.uniform3f(uEye, ...look.eye);
      gl.uniform3f(uSnout, ...look.snout);
      gl.uniform3f(uSnoutCol, ...rgb(look.snoutColour));
      gl.uniform1f(uBlush, look.blush ?? 1);
      gl.uniform1f(uCrisp, look.crisp ?? 1);
      faced = !look.bare;
    },
    // The context is left alive: the same canvas may be set up again at once, as it is when effects run twice in development.
    dispose() { gl.deleteProgram(program); gl.deleteBuffer(buffer); },
  };
}
