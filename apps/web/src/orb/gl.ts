// Draws Chief's orb: a ball of glass with slow lobes of colour turning inside it round a white core. One fragment
// shader. The lobes are points on tilted orbits inside the ball, each a soft pool of its own colour, run together
// and pulled about by a slow flow so their edges are liquid. The glass is drawn over them: a rim that catches the
// light, a highlight, and the light gathering again on the far side.
// How it holds itself comes in as four numbers: `listen` draws the colour in and sends rings toward the middle,
// `talk` pushes it out and lets the surface give with the voice, `work` sets it spinning, and `level` is how loud.
// What it is doing is shown inside it: the same balls the cursor pours into the icon of an act (wisp/shapes.ts)
// are given here as points, and lit as sheets of light at different depths in the glass. `form` is how far.
import { BALLS } from "../wisp/shapes.ts";

const VERT = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uCol[4];
uniform float uDark;
uniform float uLevel;
uniform float uListen;
uniform float uTalk;
uniform float uWork;
uniform float uSpin;
uniform vec2 uNod;
uniform vec2 uLean;
uniform vec3 uPts[${BALLS}];
uniform float uForm;
out vec4 o;

const float TAU = 6.2831853;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * uRes.y);
  float t = uTime;
  float loud = uLevel;
  // A nod: it dips, and being liquid it gives as it does, a little flatter and wider, most at its foot. On the
  // way down and back it is drawn out the other way.
  float nod = uNod.x, squeeze = uNod.y;
  p.y += 0.075 * nod;
  p.y /= 1.0 - squeeze;
  p.x /= 1.0 + squeeze * (0.6 - 0.7 * p.y);
  float ang = atan(p.y, p.x);
  // It is a drop, never a drawn circle: its outline drifts in and out a little all the way round, slowly.
  float drop = (noise(vec3(cos(ang) * 1.3, sin(ang) * 1.3, t * 0.32)) - 0.5) * 0.034 + (noise(vec3(cos(ang) * 2.6 + 7.0, sin(ang) * 2.6, t * 0.5)) - 0.5) * 0.008;
  // The surface gives with the voice: a few slow waves round it, deeper the louder it is.
  float give = uTalk * loud * (0.014 * sin(2.0 * ang + t * 3.1) + 0.009 * sin(3.0 * ang - t * 2.3) + 0.004 * sin(5.0 * ang + t * 4.6));
  float R = 0.56 * (1.0 + 0.06 * uTalk * loud - 0.045 * uListen + 0.01 * sin(t * 1.3)) * (1.0 + give + drop);
  vec2 q = p / R;
  float r = length(q);
  float aa = 2.0 / (R * 0.5 * uRes.y);
  float ball = smoothstep(1.0 + aa, 1.0 - aa, r);
  float z = sqrt(max(0.0, 1.0 - r * r));

  // Seen through glass the middle is magnified, and a slow flow pulls the colour about.
  // A nod tips it toward you: what is inside rides down with it.
  // Leaning toward the pointer, what is inside goes a little further that way than the glass does.
  vec2 in2 = q * (0.7 + 0.3 * r * r) + vec2(0.0, 0.14 * nod) - uLean * 0.11;
  vec3 flowAt = vec3(in2 * 1.7, t * 0.22);
  vec2 flow = vec2(noise(flowAt), noise(flowAt + 17.3)) - 0.5;
  vec2 w = in2 + flow * mix(0.34, 0.2, uListen);

  // Six lobes on tilted orbits. Listening draws them in; speaking throws them out; work lays them into one fast ring.
  vec3 sum = vec3(0.0);
  float wt = 0.0, near = 0.0;
  float reach = mix(0.46, 0.2, uListen) + 0.22 * uTalk * loud + 0.14 * uWork;
  for (int i = 0; i < 6; i++) {
    float f = float(i);
    float a = uSpin * (0.7 + 0.13 * f) * (mod(f, 2.0) < 0.5 ? 1.0 : -0.8) + f * 1.047;
    vec3 c = vec3(cos(a), sin(a), 0.0) * reach * (0.8 + 0.2 * sin(t * 0.7 + f * 2.0));
    float tilt = mix(0.9 + f * 0.7, 0.55, uWork);
    c.yz = rot(tilt) * c.yz;
    c.xy = rot(f * 0.9 + 0.3 * sin(t * 0.21 + f)) * c.xy;
    vec2 d = w - c.xy;
    // Nearer lobes are larger and count for more.
    float size = mix(0.3, 0.2, uWork) * (1.0 + 0.3 * c.z) * (1.0 + 0.35 * uTalk * loud);
    // Its colour reaches the whole ball, thinning with distance, so no part of the glass is ever without one.
    float k = (0.75 + 0.5 * c.z) / (1.0 + dot(d, d) / (size * size * 0.35));
    k *= k;
    sum += uCol[i - (i / 4) * 4] * k;
    wt += k;
    near += exp(-dot(d, d) / (size * size)) * (0.75 + 0.5 * c.z);
  }
  vec3 lobes = sum / wt;
  float filled = 1.0 - exp(-near * 1.9);
  // Between the lobes the glass holds a pale wash of the nearest colour, never grey and never empty.
  vec3 wash = mix(vec3(1.0), lobes, mix(0.5, 0.65, uDark));
  vec3 col = mix(wash, lobes, filled);
  // Full colour, never milky.
  col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, 1.3);
  // Silk: fine bright threads running with the flow.
  float thread = sin((w.x * rot(t * 0.1 + uSpin * 0.2)[0].x + w.y * 1.3) * 9.0 + noise(vec3(w * 2.4, t * 0.3)) * 7.0);
  col += (0.5 + 0.5 * thread) * (0.5 + 0.5 * thread) * 0.1 * filled;

  // Listening: rings travel from the rim to the middle, stronger with the voice it hears.
  // They ride the flow, so they are ripples in the liquid and not drawn circles.
  float ring = 0.5 + 0.5 * sin(length(q + flow * 0.5) * 11.0 + t * 5.0);
  col = mix(col, vec3(1.0), uListen * (0.16 + 0.6 * loud) * ring * ring * smoothstep(1.0, 0.3, r));

  // The core: white light at the heart of it, brighter and wider with its own voice. It gives way to an icon.
  float core = exp(-dot(w, w) / (0.045 + 0.09 * uTalk * loud + 0.02 * uListen));
  col = mix(col, vec3(1.0), core * (0.72 + 0.2 * uTalk * loud) * (1.0 - 0.45 * uWork) * (1.0 - uForm));

  // What it is doing: not a drawn icon but light. Three wide, soft sheets of it hang at different depths in the
  // glass, each the figure of the act in a colour of its own, fanned out round the middle and turning slowly. They
  // add where they cross, and a thin thread of white runs through where all of them meet: that is where it reads.
  // A sheet has no edge: it is brightest on the figure's own line and fades out with the distance from it.
  if (uForm > 0.003) {
    col = mix(col, col * col * col, 0.78 * uForm * smoothstep(1.0, 0.5, r));
    vec3 light = vec3(0.0);
    // Furthest back, the flare of a wide lens: thin level streaks through the figure's brightest points, each a
    // length of its own, as light smears sideways in an anamorphic lens. Faint, and gone before the glass's edge.
    float streak = 0.0;
    for (int i = 0; i < ${BALLS}; i += 3) {
      vec2 d = q + flow * 0.02 - uPts[i].xy;
      float rr = uPts[i].z;
      float n = fract(sin(float(i) * 12.9898) * 43758.5453);
      float len = rr * (4.0 + 10.0 * n * n) * (1.0 + 0.15 * sin(t * 1.7 + float(i)));
      float thin = rr * (0.22 + 0.2 * n);
      streak += (0.5 + 0.5 * n) * exp(-d.x * d.x / (len * len) - d.y * d.y / (thin * thin));
    }
    light = mix(uCol[1], vec3(1.0), 0.6) * (streak / (streak + 1.4)) * 0.55 * smoothstep(1.0, 0.6, r);
    for (int L = 0; L < 4; L++) {
      float fl = float(L);
      bool thread = L == 3;
      float turn = t * 0.5 + fl * 2.094;
      vec2 slide = thread ? vec2(0.0) : vec2(cos(turn), sin(turn)) * (0.11 + 0.025 * sin(t * 0.9 + fl));
      float size = thread ? 1.0 : 0.88 + 0.12 * fl;
      float wide = thread ? 0.86 : 1.55 - 0.2 * fl;
      vec2 at = (q + flow * (thread ? 0.03 : 0.12 - 0.04 * fl)) / size - slide;
      float f = 0.0, haze = 0.0;
      for (int i = 0; i < ${BALLS}; i++) {
        vec2 d = at - uPts[i].xy;
        float rr = uPts[i].z * wide;
        float R2 = rr * rr * 4.0;
        float d2 = dot(d, d);
        if (d2 < R2) { float a = 1.0 - d2 / R2; f += a * a * a; }
        haze += exp(-0.8 * d2 / (rr * rr));
      }
      float lit = thread ? smoothstep(0.42, 1.25, f) : haze / (haze + 0.7);
      vec3 tint = thread ? vec3(1.0) : uCol[L + 1];
      light = 1.0 - (1.0 - light) * (1.0 - tint * lit * (thread ? 0.92 : 0.78));
    }
    col = 1.0 - (1.0 - col) * (1.0 - light * uForm);
  }

  // Glass. Colour deepens where the ball turns away; the rim catches light from above and to the left; a soft
  // highlight sits on it; and the light that went in gathers again low on the far side.
  vec2 L = normalize(vec2(-0.55, 0.83));
  col = mix(col, col * col, smoothstep(0.5, 1.0, r) * 0.42);
  float facing = 0.5 + 0.5 * dot(q / max(r, 1e-3), L);
  float rim = smoothstep(0.8, 0.985, r);
  col = mix(col, vec3(1.0), rim * (0.1 + 0.6 * facing * facing));
  vec2 h = q - L * 0.56 + vec2(0.0, 0.1 * nod) + uLean * 0.06;
  col = mix(col, vec3(1.0), exp(-dot(h * vec2(1.0, 1.5), h * vec2(1.0, 1.5)) / 0.035) * 0.62);
  vec2 far = q + L * 0.5;
  col += lobes * exp(-dot(far, far) / 0.09) * 0.22 * z;
  vec2 glint = q - vec2(0.44, -0.6);
  col = mix(col, vec3(1.0), exp(-dot(glint, glint) / 0.004) * 0.35);

  // Work: one arc of light runs round the rim.
  float arc = pow(0.5 + 0.5 * cos(ang - uSpin * 1.6), 6.0);
  col = mix(col, vec3(1.0), uWork * arc * smoothstep(0.72, 0.97, r) * 0.7);

  // Outside it: a halo of its own colours, by day a wash and at night light.
  float out1 = max(r - 1.0, 0.0);
  vec3 around = mix(uCol[0], uCol[1], 0.5 + 0.5 * sin(ang + t * 0.4));
  around = mix(around, uCol[2], 0.5 + 0.5 * sin(ang * 2.0 - t * 0.3 + 1.0));
  float halo = exp(-out1 * mix(5.5, 3.6, uTalk * loud)) * (0.3 + 0.3 * uTalk * loud + 0.12 * uListen) * mix(1.0, 1.5, uDark);
  halo *= smoothstep(1.0, 0.64, length(p));

  float alpha = ball + (1.0 - ball) * halo;
  vec3 rgb = col * ball + mix(around, vec3(1.0), 0.18) * (1.0 - ball) * halo;
  float grain = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  o = vec4(clamp(rgb, 0.0, 1.0) + grain, clamp(alpha + grain, 0.0, 1.0));
}`;

/**
 * `form` is how far the figure of what it is doing has formed, 0 to 1. `nod` is how far it has dipped (1 is a full
 * nod, under 0 is the lift after one) and `squeeze` how much flatter than round it is (under 0: drawn out taller).
 */
export type OrbLook = { listen: number; talk: number; work: number; level: number; form: number; nod: number; squeeze: number; /** Which way it leans toward the pointer, x right and y up, each -1 to 1. */ lean: [number, number] };
/** `pts` is x, y, radius for each ball of the icon, in the ball's own measure: 1 is its edge, y up. */
export type OrbPainter = { draw(time: number, spin: number, look: OrbLook, pts: Float32Array): void; setColours(hex: readonly string[], dark: boolean): void; dispose(): void };

const rgb = (hex: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? [parseInt(m[1]!, 16) / 255, parseInt(m[2]!, 16) / 255, parseInt(m[3]!, 16) / 255] : [0.35, 0.4, 0.95];
};

/** Returns null where WebGL2 is missing or the shader will not build. */
export function createOrbPainter(canvas: HTMLCanvasElement): OrbPainter | null {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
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
  } catch (e) { console.warn("orb:", e); return null; }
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
  const uRes = u("uRes"), uTime = u("uTime"), uCol = u("uCol"), uDark = u("uDark"), uLevel = u("uLevel"), uListen = u("uListen"), uTalk = u("uTalk"), uWork = u("uWork"), uSpin = u("uSpin"), uPts = u("uPts"), uForm = u("uForm"), uNod = u("uNod"), uLean = u("uLean");
  gl.clearColor(0, 0, 0, 0);
  return {
    draw(time, spin, look, pts) {
      gl.uniform3fv(uPts, pts);
      gl.uniform1f(uForm, look.form);
      gl.uniform2f(uNod, look.nod, look.squeeze);
      gl.uniform2f(uLean, look.lean[0], look.lean[1]);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, time);
      gl.uniform1f(uSpin, spin);
      gl.uniform1f(uLevel, look.level);
      gl.uniform1f(uListen, look.listen);
      gl.uniform1f(uTalk, look.talk);
      gl.uniform1f(uWork, look.work);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    setColours(hex, dark) {
      gl.uniform3fv(uCol, new Float32Array([0, 1, 2, 3].flatMap((i) => rgb(hex[i % hex.length] ?? "#5566ff"))));
      gl.uniform1f(uDark, dark ? 1 : 0);
    },
    // The context is left alive: the same canvas may be set up again at once, as it is when effects run twice in development.
    dispose() { gl.deleteProgram(program); gl.deleteBuffer(buffer); },
  };
}
