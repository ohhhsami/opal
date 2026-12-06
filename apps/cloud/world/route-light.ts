// The way to a search result, drawn in light: streaks, short and long, each on a strand wound loosely round the
// path, so that together they are one cable. The streaks run along it toward the place, each strand at its own pace,
// and each fades in and out in its own time. Light runs out along the way when it is shown, and what the person has
// passed goes dark behind them. The whole way is one shape and one draw; the streaks are one small picture and the
// two materials (by day, by night) are made once: starting a trip writes no shader.
import * as THREE from "three";
import { attribute, dot, mix, normalView, positionViewDirection, sin, smoothstep, texture, time, uniform, vec2, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { clamp } from "./config.ts";
import { night, shared } from "./stuff.ts";

export type Cable = {
  mesh: THREE.Mesh;
  /** How far the light has run out along the way, 0 to 1. */
  show(k: number): void;
  /** Where the person is: the way behind them is put out. */
  pass(at: THREE.Vector3): void;
};

const STRANDS = 7, AROUND = 5, UP = new THREE.Vector3(0, 1, 0);
/** How wide the cable is, how thick a strand is, and the soft light round each. */
const CABLE = 1, THICK = [0.09, 0.21] as const, GLOW = { wide: 3.6, bright: 0.24 } as const;
/** A streak is short or long. Past `FULL` of way they all grow with it, so a long trip is not ever more of them. */
const SHORT = [1.2, 4.4] as const, LONG = [7, 30] as const, GAP = [0.5, 4] as const, FULL = 640;
/** How fast a strand's streaks run toward the place, in the world's own measure a second. */
const PACE = [5, 17] as const;
/** The streaks are drawn once: `ROWS` strands of them, each `PERIOD` of way long and then over again. */
const ROWS = 16, ACROSS = 2048, PERIOD = 240;
const between = (range: readonly [number, number], k = Math.random()): number => range[0] + (range[1] - range[0]) * k;
const eased = (a: number, b: number, x: number): number => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

/** Each row is a strand's streaks: how bright along it, how hot (toward a streak's head), a number of the streak's own, how thin. */
function drawStreaks(): THREE.DataTexture {
  const data = new Uint8Array(ACROSS * ROWS * 4), per = ACROSS / PERIOD;
  for (let row = 0; row < ROWS; row += 1) {
    let s = Math.random() * 3, done = 0;
    for (;;) {
      const long = Math.random() < 0.55 ? between(SHORT) : between(LONG, Math.random() ** 2);
      if (s + long > PERIOD - GAP[0]) break;
      const bright = 0.55 + Math.random() * 0.45, own = Math.random(), thin = Math.random();
      const from = Math.round(s * per), to = Math.round((s + long) * per);
      // The dark before a streak carries its numbers too, so nothing of the one before bleeds into it.
      for (let x = done; x < to; x += 1) {
        const i = (row * ACROSS + x) * 4, v = (x - from) / (to - from);
        // A long tail and a short bright head, both drawn out to nothing.
        data[i] = v < 0 ? 0 : 255 * bright * eased(0, 0.45, v) * (1 - eased(0.66, 1, v));
        data[i + 1] = v < 0 ? 0 : 255 * v ** 3;
        data[i + 2] = 255 * own;
        data[i + 3] = 255 * thin;
      }
      done = to;
      s += long + between(GAP, Math.random() ** 2);
    }
  }
  const picture = new THREE.DataTexture(data, ACROSS, ROWS, THREE.RGBAFormat);
  picture.wrapS = THREE.RepeatWrapping;
  picture.magFilter = picture.minFilter = THREE.LinearFilter;
  picture.needsUpdate = true;
  return picture;
}

const STREAKS = drawStreaks();
const colour = uniform(new THREE.Color("#ffffff"));
const shown = uniform(0), passed = uniform(0), reach = uniform(1), period = uniform(PERIOD);

function light(blending: THREE.Blending): MeshBasicNodeMaterial {
  const m = shared(new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending }));
  const along = attribute("along", "float");
  // The strand's row in the picture, its pace, where in the picture it starts, and how bright it is.
  const strand = attribute("strand", "vec4");
  const streak = texture(STREAKS, vec2(along.mul(reach).sub(time.mul(strand.y)).div(period).add(strand.z), strand.x));
  const front = shown.mul(1.1).sub(along);
  const lit = smoothstep(0, 0.07, front);
  const head = smoothstep(0, 0.1, front).oneMinus().mul(lit);
  // Each streak goes out and comes back in its own time.
  const fade = smoothstep(-0.8, 0.1, sin(time.mul(streak.b.mul(1.5).add(0.6)).add(streak.b.mul(41))));
  // Soft at its edge like a line of light and not a rod; a thin streak keeps only the middle of its strand.
  // By day it is colour on white and has to be full to be seen; by night it adds up, and less is enough.
  const round = dot(normalView, positionViewDirection).abs().pow(mix(0.55, 1.2, night).mul(streak.a.mul(2.4).add(1)));
  const gain = mix(2.6, 1.6, night);
  const ahead = smoothstep(passed.sub(0.025), passed, along).mul(smoothstep(0, 0.012, along.oneMinus()));
  // A streak is its own colour all along by day, and white-hot toward its head by night.
  m.colorNode = mix(colour, vec3(1, 1, 1), streak.g.mul(0.7).add(head.mul(0.5)).mul(night).clamp(0, 1));
  m.opacityNode = strand.w.mul(streak.r).mul(round).mul(fade).mul(lit).mul(ahead).mul(head.mul(1.4).add(1)).mul(gain).clamp(0, 1);
  return m;
}
// On white, light is colour laid over; in the dark it adds to what is behind it.
const BY_DAY = light(THREE.NormalBlending), BY_NIGHT = light(THREE.AdditiveBlending);

export function makeCable(curve: THREE.Curve<THREE.Vector3>, tint: string): Cable {
  const length = Math.max(1, curve.getLength());
  const steps = clamp(Math.ceil(length / 1.5), 12, 1200);
  const way = curve.getSpacedPoints(steps);
  const grow = Math.max(1, length / FULL);
  const rings = steps + 1, tubes = STRANDS * 2, count = rings * AROUND * tubes;
  const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), alongs = new Float32Array(count), strands = new Float32Array(count * 4);
  const index = new Uint32Array(steps * AROUND * 6 * tubes);
  const tangent = new THREE.Vector3(), side = new THREE.Vector3(), lift = new THREE.Vector3(), centre = new THREE.Vector3();
  // Across the way and up from it, at every step of it.
  const sides: THREE.Vector3[] = [], lifts: THREE.Vector3[] = [];
  for (let i = 0; i < rings; i += 1) {
    tangent.subVectors(way[Math.min(steps, i + 1)]!, way[Math.max(0, i - 1)]!).normalize();
    side.crossVectors(tangent, UP).normalize();
    sides.push(side.clone());
    lifts.push(lift.crossVectors(side, tangent).clone());
  }

  let v = 0, f = 0;
  /** One strand, the whole way: a thin tube `off` from the middle that turns as it goes. Its streaks are drawn on it. */
  const tube = (turn: number, twist: number, off: number, thick: number, row: number, pace: number, start: number, bright: number): void => {
    const base = v;
    for (let i = 0; i < rings; i += 1) {
      const s = (i / steps) * length, a = turn + twist * s;
      centre.copy(way[i]!).addScaledVector(sides[i]!, Math.cos(a) * off).addScaledVector(lifts[i]!, Math.sin(a) * off);
      for (let j = 0; j < AROUND; j += 1, v += 1) {
        const phi = (j / AROUND) * Math.PI * 2, c = Math.cos(phi), d = Math.sin(phi);
        const x = sides[i]!.x * c + lifts[i]!.x * d, y = sides[i]!.y * c + lifts[i]!.y * d, z = sides[i]!.z * c + lifts[i]!.z * d;
        positions.set([centre.x + x * thick, centre.y + y * thick, centre.z + z * thick], v * 3);
        normals.set([x, y, z], v * 3);
        alongs[v] = i / steps;
        strands.set([row, pace, start, bright], v * 4);
      }
    }
    for (let i = 0; i < steps; i += 1) for (let j = 0; j < AROUND; j += 1, f += 6) {
      const a = base + i * AROUND + j, b = base + i * AROUND + ((j + 1) % AROUND);
      index.set([a, a + AROUND, b, b, a + AROUND, b + AROUND], f);
    }
  };

  for (let n = 0; n < STRANDS; n += 1) {
    // One strand runs down the middle; the rest wind round it the same way, each at its own pace.
    const off = n === 0 ? 0 : CABLE * (0.4 + 0.6 * Math.random());
    const turn = (n / STRANDS) * Math.PI * 2 + Math.random(), twist = (Math.PI * 2) / (between([44, 70]) * grow);
    const thick = between(THICK) * Math.sqrt(grow), row = (Math.floor(Math.random() * ROWS) + 0.5) / ROWS, pace = between(PACE) * grow, start = Math.random();
    tube(turn, twist, off, thick, row, pace, start, 1);
    tube(turn, twist, off, thick * GLOW.wide, row, pace, start, GLOW.bright);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute("along", new THREE.BufferAttribute(alongs, 1));
  geometry.setAttribute("strand", new THREE.BufferAttribute(strands, 4));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  const mesh = new THREE.Mesh(geometry, night.value > 0.5 ? BY_NIGHT : BY_DAY);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  colour.value.set(tint);
  reach.value = length;
  period.value = PERIOD * grow;
  shown.value = 0;
  passed.value = 0;

  let at = 0;
  return {
    mesh,
    show(k) { shown.value = k; },
    pass(pos) {
      // The person only goes forward along the way, so the nearest point is looked for from the last one on.
      while (at < steps && way[at + 1]!.distanceToSquared(pos) <= way[at]!.distanceToSquared(pos)) at += 1;
      passed.value = at / steps;
    },
  };
}

/** A small piece of the way in each of its materials, for writing their shaders before the first trip. */
export function cableSample(): THREE.Group {
  const group = new THREE.Group();
  const { mesh } = makeCable(new THREE.LineCurve3(new THREE.Vector3(), new THREE.Vector3(0, 0, 6)), "#ffffff");
  mesh.material = BY_DAY;
  const other = new THREE.Mesh(mesh.geometry, BY_NIGHT);
  other.frustumCulled = false;
  group.add(mesh, other);
  return group;
}
