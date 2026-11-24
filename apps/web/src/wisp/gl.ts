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
uniform vec2 uRes;
uniform float uTime;
uniform float uDark;
uniform float uPx;
out vec4 o;

vec3 pal(float k) {
  k = fract(k) * 3.0;
  return k < 1.0 ? mix(uCol[0], uCol[1], k) : k < 2.0 ? mix(uCol[1], uCol[2], k - 1.0) : mix(uCol[2], uCol[0], k - 2.0);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float f = 0.0, halo = 0.0;
  vec2 g = vec2(0.0);
  vec3 cs = vec3(0.0), hc = vec3(0.0);
  for (int i = 0; i < ${BALLS}; i++) {
    vec2 d = p - uB[i].xy;
    float r = uB[i].z;
    float R2 = r * r * 5.3;
    float d2 = dot(d, d);
    vec3 ci = pal(float(i) / ${BALLS}.0 + uTime * 0.06);
    // A field that ends: only neighbours merge, so a stroke stays a stroke and a ring stays open.
    if (d2 < R2) {
      float a = 1.0 - d2 / R2;
      float w = a * a * a;
      f += w;
      g += (-6.0 * a * a / R2) * d;
      cs += w * ci;
    }
    float hw = exp(-d2 / (r * r * 15.0));
    halo += hw;
    hc += hw * ci;
  }
  const float T = 0.36;
  float slope = max(length(g), 1e-4);
  // Distance to the surface in pixels, for an edge one pixel soft at any size.
  float body = clamp((f - T) / slope / uPx * 0.8 + 0.5, 0.0, 1.0);
  vec3 col = cs / max(f, 1e-4);
  float depth = clamp((f - T) / 1.3, 0.0, 1.0);

  // Light it as a drop: the field is its height.
  vec3 n = normalize(vec3(-g * 7.0 * uPx, 1.0));
  vec3 L = normalize(vec3(-0.5, -0.62, 0.6));
  float diff = clamp(dot(n, L), 0.0, 1.0);
  float spec = pow(clamp(dot(n, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0, 1.0), 42.0);
  vec3 lit = col * (0.8 + 0.34 * diff);
  lit = mix(lit, vec3(1.0), depth * depth * mix(0.34, 0.5, uDark));
  lit += spec * 0.75;
  // A thin brighter skin where the drop curves away.
  lit += col * pow(1.0 - depth, 4.0) * 0.18;

  vec3 glow = mix(hc / max(halo, 1e-4), vec3(1.0), 0.12);
  float ga = (1.0 - exp(-halo * 0.8)) * mix(0.3, 0.62, uDark) * (1.0 - body);
  vec3 rgb = lit * body + glow * ga;
  // By day the halo is a wash of colour. At night it is light, added to what is behind it.
  float alpha = body + ga * mix(1.0, 0.35, uDark);
  o = vec4(rgb, alpha);
}`;

export type Painter = { draw(balls: Float32Array, time: number): void; setColours(hex: readonly string[], dark: boolean): void; dispose(): void };

const rgb = (hex: string): [number, number, number] => {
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
  gl.uniform1f(uPx, px);
  gl.clearColor(0, 0, 0, 0);
  return {
    draw(balls, time) {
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
    // The context is left alive: the same canvas may be set up again at once, as it is when effects run twice in development.
    dispose() { gl.deleteProgram(program); gl.deleteBuffer(buffer); },
  };
}
