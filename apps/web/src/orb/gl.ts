// Draws Chief's orb: a ball of glass with slow lobes of colour turning inside it round a white core. One fragment
// shader. The lobes are points on tilted orbits inside the ball, each a soft pool of its own colour, run together
// and pulled about by a slow flow so their edges are liquid. The glass is drawn over them: a rim that catches the
// light, a highlight, and the light gathering again on the far side.
// How it holds itself comes in as four numbers: `listen` draws the colour in and sends rings toward the middle,
// `talk` pushes it out and lets the surface give with the voice, `work` sets it spinning, and `level` is how loud.
// What it is doing is shown inside it: the same balls the cursor pours into the icon of an act (wisp/shapes.ts)
// are given here as points, and lit as sheets of light at different depths in the glass. `form` is how far.
// Struck, it bounces (`hop`) and throws off a few drops of itself, which fall and are gone (`splash`).
// With each word it speaks a wave of light leaves its edge, its colours split as through a lens (`waves`).
// Your voice, pitch by pitch (`bands`), stands across its middle while it listens, a comb of fine upright lines of
// light shaped like its pitches, swayed by water and gathered into a moving web, never a drawn shape.
import { BANDS } from "@egg/voice";
import { BALLS } from "../wisp/shapes.ts";

/** How many words' waves can be out at once, and how long one runs in seconds. */
export const WAVES = 6;
export const WAVE_S = 1.2;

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
uniform float uHop;
uniform vec3 uSplash;
uniform vec2 uWave[${WAVES}];
uniform vec3 uPts[${BALLS}];
uniform float uForm;
uniform float uBand[${BANDS}];
uniform float uBallPx;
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
vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
// Cells of light, as the surface of water gathers it: small on the edges between cells, so a web of thin lines.
float cells(vec2 p, float t) {
  vec2 i = floor(p), f = fract(p);
  float f1 = 8.0, f2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 d = g + 0.5 + 0.42 * sin(t + TAU * hash2(i + g)) - f;
    float dd = dot(d, d);
    if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd;
  }
  return sqrt(f2) - sqrt(f1);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * uRes.y);
  float t = uTime;
  float loud = uLevel;
  // A nod: it dips, and being liquid it gives as it does, a little flatter and wider, most at its foot. On the
  // way down and back it is drawn out the other way.
  float nod = uNod.x, squeeze = uNod.y;
  vec2 p0 = p;
  p.y += 0.075 * nod + uHop;
  vec2 pc = p;
  p.y /= 1.0 - squeeze;
  p.x /= 1.0 + squeeze * (0.6 - 0.7 * p.y);
  // Past its halo, its waves and its drops nothing is drawn: those corners of the canvas cost nothing.
  if (min(length(p), length(p0)) > 1.0) { o = vec4(0.0); return; }
  float ang = atan(p.y, p.x);
  // It is a drop, never a drawn circle: its outline drifts in and out a little all the way round, slowly.
  float drop = (noise(vec3(cos(ang) * 1.3, sin(ang) * 1.3, t * 0.32)) - 0.5) * 0.034 + (noise(vec3(cos(ang) * 2.6 + 7.0, sin(ang) * 2.6, t * 0.5)) - 0.5) * 0.008;
  // The surface gives with the voice: a few slow waves round it, deeper the louder it is.
  float give = uTalk * loud * (0.014 * sin(2.0 * ang + t * 3.1) + 0.009 * sin(3.0 * ang - t * 2.3) + 0.004 * sin(5.0 * ang + t * 4.6));
  // And with each pitch of your voice, a little: low ones in long slow waves round it, high ones in short quick ones.
  for (int b = 0; b < ${BANDS}; b++) { float fb = float(b); give += uListen * uBand[b] * 0.0045 * sin((fb + 2.0) * ang + t * (1.3 + 0.37 * fb) + 1.7 * fb); }
  float R = 0.56 * (1.0 + 0.06 * uTalk * loud - 0.045 * uListen + 0.01 * sin(t * 1.3)) * (1.0 + give + drop);
  vec2 q = p / R;
  float r = length(q);
  float aa = 2.0 / (R * 0.5 * uRes.y);
  float ball = smoothstep(1.0 + aa, 1.0 - aa, r);
  float z = sqrt(max(0.0, 1.0 - r * r));
  vec2 L = normalize(vec2(-0.55, 0.83));
  float since = uSplash.x;
  vec3 col = vec3(0.0);
  // What is inside the glass is worked out only where the glass is: three quarters of the canvas is outside it.
  if (ball > 0.0) {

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
  col = mix(wash, lobes, filled);
  // Full colour, never milky.
  col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, 1.3);
  // Silk: fine bright threads running with the flow.
  float thread = sin((w.x * rot(t * 0.1 + uSpin * 0.2)[0].x + w.y * 1.3) * 9.0 + noise(vec3(w * 2.4, t * 0.3)) * 7.0);
  col += (0.5 + 0.5 * thread) * (0.5 + 0.5 * thread) * 0.1 * filled;

  // Listening: rings travel from the rim to the middle, stronger with the voice it hears.
  // They ride the flow, so they are ripples in the liquid and not drawn circles.
  float ring = 0.5 + 0.5 * sin(length(q + flow * 0.5) * 11.0 + t * 5.0);
  col = mix(col, vec3(1.0), uListen * (0.16 + 0.6 * loud) * ring * ring * smoothstep(1.0, 0.3, r));

  // Struck: one ring of light runs out through it from the middle.
  if (since >= 0.0 && since < 0.7) { float ripple = length(q + flow * 0.45) - since * 2.1; col = mix(col, vec3(1.0), 0.26 * uSplash.z * exp(-ripple * ripple / 0.02) * (1.0 - since / 0.7)); }

  // The core: white light at the heart of it, brighter and wider with its own voice. It gives way to an icon.
  float core = exp(-dot(w, w) / (0.045 + 0.09 * uTalk * loud + 0.02 * uListen));
  col = mix(col, vec3(1.0), core * (0.72 + 0.2 * uTalk * loud) * (1.0 - 0.45 * uWork) * (1.0 - uForm));

  // Your voice, pitch by pitch, while it listens (its own only pulses it): its shape across the middle, each
  // pitch a hill in its own place, low to the left and high to the right, rising as that pitch is loud. It is made
  // of fine upright lines, a comb of light: warm above a bright wandering line, cool below it, fading out toward
  // its top. Water sways the lines and gathers their light into a moving web, so it is light, never a drawn shape.
  float voice = uListen * (1.0 - uForm);
  if (voice > 0.01) {
    float sum = 0.0;
    for (int b = 0; b < ${BANDS}; b++) sum += uBand[b];
    float on = voice * smoothstep(0.03, 0.22, sum / ${BANDS.toFixed(1)});
    if (on > 0.003) {
      float web = exp(-7.0 * cells(q * 2.4 + flow * 1.4 + vec2(0.0, t * 0.1), t * 0.9));
      vec2 at = q + flow * vec2(0.08, 0.14);
      float x = at.x;
      float env = 0.0;
      for (int b = 0; b < ${BANDS}; b++) { float d = (x - (-0.78 + 1.56 * float(b) / ${(BANDS - 1).toFixed(1)})) / 0.21; env += uBand[b] * exp(-d * d); }
      env *= max(0.0, 1.0 - x * x) * (0.8 + 0.4 * noise(vec3(x * 3.0, t * 1.3, 5.0)));
      float dy = at.y - (0.05 * sin(x * 2.3 + t * 1.1) * (0.4 + env));
      float h = dy > 0.0 ? dy / (0.08 + 1.25 * env) : -dy / (0.06 + 0.55 * env);
      float body = smoothstep(1.0, 0.25, h);
      float comb = 0.5 + 0.5 * cos(TAU * 23.0 * x);
      // Drawn small, its lines would be finer than the screen can show: they melt into a wash.
      comb = mix(1.0, mix(0.08, 1.0, comb * comb), smoothstep(110.0, 190.0, uBallPx));
      vec3 warm = mix(vec3(1.0, 0.26, 0.5), uCol[0], 0.3), cool = mix(vec3(0.28, 0.5, 1.0), uCol[2], 0.3);
      vec3 above = mix(mix(vec3(1.0, 0.8, 0.94), warm, smoothstep(0.0, 0.55, h)), warm * warm, smoothstep(0.55, 1.0, h));
      vec3 below = mix(vec3(0.84, 0.88, 1.0), cool, smoothstep(0.0, 0.45, h));
      vec3 hue = mix(below, above, smoothstep(-0.03, 0.03, dy));
      float fade = smoothstep(1.0, 0.84, r) * on;
      col = mix(col, hue, min(1.0, body * comb * (0.75 + 0.45 * web)) * 0.92 * fade);
      // The bright line it stands on.
      col = mix(col, vec3(1.0, 0.93, 0.98), exp(-dy * dy / 0.0035) * (0.2 + 0.35 * env) * comb * fade);
      // And all through the glass, faintly, the same web of light, with the voice.
      col = mix(col, vec3(1.0), web * 0.08 * on * smoothstep(1.0, 0.45, r));
    }
  }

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
  } // inside the glass

  // Outside it: a halo of its own colours, by day a wash and at night light.
  float out1 = max(r - 1.0, 0.0);
  vec3 around = mix(uCol[0], uCol[1], 0.5 + 0.5 * sin(ang + t * 0.4));
  around = mix(around, uCol[2], 0.5 + 0.5 * sin(ang * 2.0 - t * 0.3 + 1.0));
  float halo = exp(-out1 * mix(5.5, 3.6, uTalk * loud)) * (0.3 + 0.3 * uTalk * loud + 0.12 * uListen) * mix(1.0, 1.5, uDark);
  halo *= smoothstep(1.0, 0.64, length(p));

  float alpha = ball + (1.0 - ball) * halo;
  vec3 rgb = col * ball + mix(around, vec3(1.0), 0.18) * (1.0 - ball) * halo;

  // Each word: a thin wave of light leaves its edge and runs out, slowing, and is gone. A slow flow bends its line,
  // and its colours come apart as through a lens: cool inside, its own colour, warm outside.
  float pr = length(pc), pa = atan(pc.y, pc.x);
  for (int i = 0; i < ${WAVES}; i++) {
    float age = uWave[i].x;
    if (age < 0.0) continue;
    float life = age / ${WAVE_S.toFixed(2)};
    float k = uWave[i].y * pow(1.0 - life, 1.5) * smoothstep(0.0, 0.08, age);
    float at = 0.56 * mix(0.97, 1.6, 1.0 - pow(1.0 - life, 2.6));
    // Its line bends at most 0.05 and its colours reach 0.13 past it: further off, this wave adds nothing here.
    if (abs(pr - at) > 0.2 || ball > 0.999) continue;
    float bend = (noise(vec3(cos(pa) * 1.8, sin(pa) * 1.8, t * 0.7 + float(i) * 3.1)) - 0.5) * (0.025 + 0.06 * life)
               + 0.006 * sin(pa * 7.0 + t * 2.0 + float(i));
    float d = pr - at - bend;
    float width = 0.009 + 0.024 * life, split = 0.007 + 0.02 * life;
    vec3 band = vec3(exp(-pow((d - split) / width, 2.0)), exp(-pow(d / width, 2.0)), exp(-pow((d + split) / width, 2.0)));
    vec3 warm = mix(vec3(1.0, 0.3, 0.48), uCol[0], 0.25), cool = mix(vec3(0.28, 0.5, 1.0), uCol[2], 0.25);
    vec3 tint = (warm * band.x + mix(around, vec3(1.0), 0.35) * band.y + cool * band.z) / max(band.x + band.y + band.z, 1e-4);
    tint = mix(tint, sqrt(tint), 0.45 * uDark);
    float a = min(1.0, max(band.x, max(band.y, band.z)) * k * mix(0.42, 0.6, uDark)) * (1.0 - ball) * smoothstep(0.99, 0.84, length(p0));
    rgb = mix(rgb, tint, a);
    alpha = mix(alpha, 1.0, a);
  }

  // A splash: a few drops of it leave the top and sides, drawn out as they go, fall a little, and are gone. Each
  // is a bead of glass in one of its colours. They come from behind the ball's edge, so they are part of it at first.
  if (since >= 0.0 && since < 1.0) {
    float gone = 1.0 - exp(-5.0 * since);
    float wet = 0.0;
    vec3 beads = vec3(0.0);
    for (int i = 0; i < 9; i++) {
      float f = float(i);
      float n = fract(sin((f + uSplash.y) * 12.9898) * 43758.5453), m = fract(n * 57.31 + 0.37);
      float a = (f + 0.8 * n) / 9.0 * 3.9 - 0.38;
      vec2 dir = vec2(cos(a), sin(a));
      vec2 c = dir * (0.46 + (0.15 + 0.2 * m) * gone * uSplash.z) - vec2(0.0, 0.85 * since * since);
      float size = (0.016 + 0.024 * n) * smoothstep(0.0, 0.06, since) * (1.0 - smoothstep(0.25 + 0.3 * m, 0.5 + 0.35 * m, since));
      if (size < 0.001) continue;
      vec2 d = p0 - c;
      float along = dot(d, dir);
      d = (d - dir * along * (1.0 - 1.0 / (1.0 + 1.6 * exp(-7.0 * since)))) / size;
      float rd = length(d);
      float cover = smoothstep(1.0 + 1.5 / (size * 0.5 * uRes.y), 1.0 - 1.5 / (size * 0.5 * uRes.y), rd);
      vec3 bead = mix(uCol[i - (i / 4) * 4], vec3(1.0), 0.16);
      bead = mix(bead, bead * bead, smoothstep(0.45, 1.0, rd) * 0.4);
      vec2 hd = d - L * 0.42;
      bead = mix(bead, vec3(1.0), exp(-dot(hd, hd) / 0.1) * 0.75);
      beads += bead * cover;
      wet += cover;
    }
    float drops = min(wet, 1.0) * (1.0 - ball) * smoothstep(0.99, 0.9, length(p0));
    rgb = mix(rgb, beads / max(wet, 1e-4), drops);
    alpha = mix(alpha, 1.0, drops);
  }
  float grain = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  o = vec4(clamp(rgb, 0.0, 1.0) + grain, clamp(alpha + grain, 0.0, 1.0));
}`;

/**
 * `form` is how far the figure of what it is doing has formed, 0 to 1. `nod` is how far it has dipped (1 is a full
 * nod, under 0 is the lift after one) and `squeeze` how much flatter than round it is (under 0: drawn out taller). `hop` is how far a bounce has it down, in
 * the canvas's measure (1 is half its side). `splash` is how long ago it was struck in seconds (under 0: never),
 * a number that tells one splash from the next, and how hard.
 * `waves` is, for each of the last WAVES words, how long ago it began in seconds (under 0: none) and how hard, in turn.
 */
export type OrbLook = { listen: number; talk: number; work: number; level: number; form: number; nod: number; squeeze: number; /** Which way it leans toward the pointer, x right and y up, each -1 to 1. */ lean: [number, number]; hop?: number; splash?: [number, number, number]; waves?: Float32Array; /** How loud the voice is at each of BANDS pitches, low to high, 0 to 1. */ bands?: Float32Array; /** How wide the ball is on the screen, in CSS px. */ px?: number };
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
  const uBand = u("uBand"), uBallPx = u("uBallPx");
  const quiet = new Float32Array(BANDS);
  const uRes = u("uRes"), uTime = u("uTime"), uCol = u("uCol"), uDark = u("uDark"), uLevel = u("uLevel"), uListen = u("uListen"), uTalk = u("uTalk"), uWork = u("uWork"), uSpin = u("uSpin"), uPts = u("uPts"), uForm = u("uForm"), uNod = u("uNod"), uLean = u("uLean"), uHop = u("uHop"), uSplash = u("uSplash"), uWave = u("uWave");
  const none = new Float32Array(WAVES * 2).fill(-1);
  gl.clearColor(0, 0, 0, 0);
  return {
    draw(time, spin, look, pts) {
      gl.uniform3fv(uPts, pts);
      gl.uniform1f(uForm, look.form);
      gl.uniform2f(uNod, look.nod, look.squeeze);
      gl.uniform2f(uLean, look.lean[0], look.lean[1]);
      gl.uniform1f(uHop, look.hop ?? 0);
      gl.uniform2fv(uWave, look.waves ?? none);
      gl.uniform1fv(uBand, look.bands ?? quiet);
      gl.uniform1f(uBallPx, look.px ?? 280);
      gl.uniform3f(uSplash, look.splash?.[0] ?? -1, look.splash?.[1] ?? 0, look.splash?.[2] ?? 1);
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
