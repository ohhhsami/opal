// Swarms (plan/38-figure-look.md): many small cut shapes that move by themselves about a middle. Every mote of a
// swarm is one mesh, and where each one is now is worked out where it is drawn, from the clock and the mote's own
// numbers, so a swarm of a hundred and sixty costs two draws and no tick: an orbit round a nucleus, a murmuration
// that stretches and folds, sparks that rise and go, dust that wanders.
import { roomPaint, worldFromClip } from "../../lamp-light.ts";
import { penInk, pigment, rimInk } from "./night.ts";
import { abs, attribute, float, cameraProjectionMatrix, ceil, cos, floor, fract, length, max, min, mix, mod, modelScale, modelViewMatrix, positionLocal, pow, sign, sin, smoothstep, step, time, vec3, vec4 } from "three/tsl";
import { BackSide, BufferAttribute, Group, Mesh, MeshBasicNodeMaterial, Sphere, Vector3 } from "three/webgpu";
import type { BufferGeometry, Color, Object3D } from "three/webgpu";
import type { Node } from "three/webgpu";
import type { CreatureLook, Swarm, SwarmKind } from "@egg/schema";
import { building, geometryOf } from "./build.ts";
import { said as shapeSaid, slab } from "./card.ts";
import { grown, lineRound } from "./line.ts";
import type { Dressed } from "./look.ts";
import { said } from "./motion.ts";

const TAU = Math.PI * 2;
type V = Node<"vec3">;
type F = Node<"float">;

/** Each mote's own numbers: which it is, and three between 0 and 1 that keep it out of step with the rest. */
const mote = () => attribute("mote", "vec4");
const pace = () => time.mul(said.number("swarmSpeed"));
const reach = () => said.vector("swarmReach");

/** Where a mote is now, about the swarm's middle, and how large it is drawn, 0 to 1. */
function where(kind: SwarmKind): { at: V; scale: F } {
  const m = mote();
  const [i, a, b, c] = [m.x, m.y, m.z, m.w];
  const t = pace();
  const r = reach();
  if (kind === "orbit") {
    const rings = said.number("swarmRings");
    const ring = mod(i, rings);
    const per = max(ceil(said.number("swarmCount").div(rings)), 1);
    // Each ring starts turned on from the one before, so one mote a ring does not set out bunched with the rest.
    const angle = floor(i.div(rings)).div(per).mul(TAU).add(ring.mul(2.39996)).add(t.mul(TAU * 0.35).mul(ring.mul(0.23).add(1)));
    const flat = vec3(cos(angle).mul(r.x), 0, sin(angle).mul(r.z));
    const tilt = said.number("swarmTilt");
    const tipped = vec3(flat.x, flat.z.mul(sin(tilt)).negate(), flat.z.mul(cos(tilt)));
    const round = ring.mul(Math.PI).div(rings).add(t.mul(0.05));
    const at = vec3(tipped.x.mul(cos(round)).add(tipped.z.mul(sin(round))), tipped.y.mul(r.y.div(max(r.x, 1e-3))), tipped.z.mul(cos(round)).sub(tipped.x.mul(sin(round))));
    return { at, scale: float(1) };
  }
  if (kind === "flock") {
    // One leader's path, and every bird a little behind it along that path and off to one side: a long cloud that
    // stretches where the path is fast and bunches where it turns. The path goes round the middle, in front and
    // behind by turns, swelling and shrinking as it goes, so it never sits on one side for long.
    const lag = t.mul(0.5).sub(a.mul(1.6));
    const round = lag.mul(0.55).add(sin(lag.mul(0.37)).mul(0.6));
    const swell = sin(lag.mul(1.3)).mul(0.3).add(0.7);
    const path = vec3(cos(round).mul(swell), sin(lag.mul(1.1).add(1)).mul(0.6), sin(round).mul(cos(lag.mul(0.9)).mul(0.3).add(0.7))).mul(r);
    const side = vec3(cos(lag.mul(0.8)), sin(lag.mul(1.1)).mul(0.4), sin(lag.mul(0.8)).negate());
    const breathe = sin(t.mul(0.7).add(a.mul(3))).mul(0.4).add(0.6);
    const at = path.add(side.mul(b.sub(0.5)).mul(r.x).mul(0.6).mul(breathe)).add(vec3(0, c.sub(0.5).mul(r.y).mul(0.35), 0)).add(vec3(sin(time.mul(2.3).add(i)), cos(time.mul(1.9).add(i.mul(1.7))), sin(time.mul(2.1).add(i.mul(0.6)))).mul(0.025));
    return { at, scale: float(1) };
  }
  if (kind === "rise") {
    const f = fract(t.mul(0.35).add(a));
    // Narrowing as it climbs, as a flame does; `tilt` opens it instead, as seeds fan from a head.
    const narrow = f.mul(said.number("swarmTilt").mul(180 / Math.PI / 30).sub(0.6)).add(1);
    const at = vec3(b.sub(0.5).mul(2).mul(r.x).mul(narrow).add(sin(time.mul(2.1).add(i)).mul(0.04)), f.mul(r.y), c.sub(0.5).mul(2).mul(r.z).mul(narrow).add(cos(time.mul(1.7).add(i)).mul(0.04)));
    // Run backwards it falls, and is then young at the top: it comes in there and thins away toward the floor.
    const age = mix(f, f.oneMinus(), step(said.number("swarmSpeed"), float(-1e-6)));
    return { at, scale: smoothstep(0, 0.12, age).mul(pow(age.oneMinus(), 0.8)) };
  }
  const at = vec3(sin(t.mul(a.mul(0.4).add(0.3)).add(b.mul(TAU))), sin(t.mul(b.mul(0.3).add(0.25)).add(c.mul(TAU))), sin(t.mul(c.mul(0.3).add(0.35)).add(a.mul(TAU)))).mul(r);
  return { at, scale: sin(time.mul(3).add(i)).mul(0.25).add(0.75) };
}

/** A point of a mote's own shape, turned and beating as the mote does. */
function shaped(v: V): V {
  const m = mote();
  const spin = said.number("swarmSpin");
  const angle = pace().mul(spin).add(m.y).mul(TAU).mul(abs(sign(spin)));
  const turned = vec3(v.x.mul(cos(angle)).sub(v.y.mul(sin(angle))), v.x.mul(sin(angle)).add(v.y.mul(cos(angle))), v.z);
  const beat = abs(sin(time.mul(9).add(m.y.mul(TAU)))).mul(0.75).add(0.25);
  return vec3(turned.x, turned.y.mul(mix(1, beat, said.number("swarmFlap"))), turned.z);
}

const times = (matrix: Node<"mat4">, v: Node<"vec4">): Node<"vec4"> => matrix.mul(v) as unknown as Node<"vec4">;

/**
 * Where a mote is once its creature has had its say (`pets/act.ts`): the whole swarm thrown wider as the creature
 * leaves the floor or speaks, and come down to settle on the floor, spread a little, as it sits or sleeps.
 */
function acted(at: V): V {
  const act = said.vector("swarmAct");
  const out = at.mul(act.y.add(1));
  const low = said.number("swarmFloor").add(abs(out.y).mul(0.12)).add(0.02);
  const spread = act.x.mul(0.25).add(1);
  return vec3(out.x.mul(spread), mix(out.y, low, act.x), out.z.mul(spread));
}

function clipOf(kind: SwarmKind): { clip: Node<"vec4">; scale: F } {
  const { at: about, scale } = where(kind);
  const at = acted(about);
  const middle = times(modelViewMatrix, vec4(at, 1));
  const view = middle.add(vec4(shaped(positionLocal).mul(modelScale.x).mul(scale), 0));
  return { clip: times(cameraProjectionMatrix, view), scale };
}

const made = new Map<string, MeshBasicNodeMaterial>();

/** The material a swarm of one kind is filled with, or its line drawn with. One of each serves every swarm. */
function material(kind: SwarmKind, line: boolean, strokes = false): MeshBasicNodeMaterial {
  const key = `${kind}/${line}${strokes ? "/pen" : ""}`;
  const known = made.get(key);
  if (known) return known;
  const m = new MeshBasicNodeMaterial(line ? { side: BackSide } : {});
  m.name = `swarm-${key}`;
  const { clip, scale } = clipOf(kind);
  if (line) {
    const hull = attribute("hull", "vec3");
    // A mote that has shrunk away takes its line with it.
    m.vertexNode = grown(clip, shaped(hull).mul(modelScale.x), length(hull).mul(min(scale.mul(4), 1)));
    m.colorNode = roomPaint(rimInk(said.colour("lineColour")), worldFromClip(clip));
  } else {
    m.vertexNode = clip;
    const colour = pigment(attribute("color", "vec3"), 0.32);
    m.colorNode = roomPaint(strokes ? penInk(colour) : colour, worldFromClip(clip));
  }
  m.userData.shared = true;
  made.set(key, m);
  return m;
}

const kept = new Map<string, BufferGeometry>();

/** Every mote of a swarm, each about its own middle, each with its numbers. */
function motesOf(s: Swarm): BufferGeometry {
  const key = JSON.stringify(s);
  const known = kept.get(key);
  if (known) return known;
  const b = building();
  if (s.shape === "text" || s.shape === "scribble") b.penAcross = [];
  const numbers: number[] = [];
  const rand = (i: number, k: number) => {
    const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const written = (s.rows ?? []).join("").replace(/ /g, "") || "?";
  for (let i = 0; i < s.count; i++) {
    const before = b.position.length / 3;
    // A swarm of text is one character a mote, each the next of what is written.
    // A swarm of scribbles is a different one a mote, each drawn once.
    const says = s.shape === "text" ? { ...shapeSaid(s), rows: [written[i % written.length]!], frames: undefined } : s.shape === "scribble" ? { ...shapeSaid(s), seed: (s.seed ?? 0) + i, boil: 1 } : shapeSaid(s);
    slab(b, s.shape, s.size, says, s.thick, s.colours[i % s.colours.length]!, { x: 0, y: 0, z: 0, turn: 0, scale: 1, copy: 0 });
    // Out of step, but spread evenly along a flock and up a column of sparks.
    const a = s.kind === "orbit" ? rand(i, 1) : (i + rand(i, 1) * 0.8) / s.count;
    for (let v = before; v < b.position.length / 3; v++) numbers.push(i, a, rand(i, 2), rand(i, 3));
  }
  const g = geometryOf(b);
  g.setAttribute("mote", new BufferAttribute(new Float32Array(numbers), 4));
  const far = Math.hypot(...s.reach) * 1.8 + Math.max(...s.size);
  g.boundingSphere = new Sphere(new Vector3(), far);
  g.userData.shared = true;
  kept.set(key, g);
  if (kept.size > 128) kept.delete(kept.keys().next().value!);
  return g;
}

/** Hangs every swarm of the look on the creature, each from its anchor. */
export function swarmOn(creature: Dressed, look: CreatureLook, line: Color): void {
  for (const s of look.swarms ?? []) {
    const anchor: Object3D = creature.anchors[s.at as keyof Dressed["anchors"]] ?? creature.anchors.body ?? creature.anchors.root ?? creature.group;
    const holder = new Group();
    holder.name = "swarm";
    holder.position.set(...s.pos);
    const mesh = new Mesh(motesOf(s), material(s.kind, false, s.shape === "text" || s.shape === "scribble"));
    mesh.name = "flat-swarm";
    mesh.castShadow = false;
    Object.assign(mesh.userData, {
      swarm: true,
      swarmSpeed: s.speed,
      swarmReach: new Vector3(...s.reach),
      swarmCount: s.count,
      swarmRings: s.rings,
      swarmTilt: (s.tilt * Math.PI) / 180,
      swarmFlap: s.flap,
      swarmSpin: s.spin,
      swarmAct: new Vector3(),
      swarmFloor: 0,
    });
    if (s.line) lineRound(mesh, creature.group, line, look.line.weight, undefined, material(s.kind, true));
    holder.add(mesh);
    anchor.add(holder);
  }
}
