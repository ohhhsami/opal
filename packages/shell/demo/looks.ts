// The outline look (plan/38-figure-look.md). The page shows the ten creatures in it on the floor, and over them a
// crowd of figures of other kinds, each a creature document in src/scene/objects/pets/figures.
// ?show=ten, crowd or hundred shows one of those alone; ?only=mitt,telly picks documents; ?species=fox picks creatures.
// ?felt puts the felt one behind each of the ten. ?count=100 sets the hundred. ?sheet stands the crowd still in rows.
// ?stage=2, ?turn=0.6, ?pace=0.5, ?far=20, ?y=0.3, ?fov=30 as in demo/pets. ?t=3 freezes a moment.
// ?line=%23ff4f3a, ?weight=0.016 and ?shade=0 change the pen and the light for everyone.
import { clampCreature } from "@egg/schema/creature";
import type { CreatureDoc, CreatureMove } from "@egg/schema/creature";
import { clampLook } from "@egg/schema/creature-look";
import { makeMaterials } from "../src/scene/objects/materials.ts";
import { FELT } from "../src/scene/objects/looks/look.ts";
import { OUTLINE } from "../src/scene/objects/looks/outline.ts";
import { makeCreature } from "../src/scene/objects/pets/creature.ts";
import type { Creature } from "../src/scene/objects/pets/pet.ts";
import { SPECIES } from "../src/types.ts";
import { makeStage } from "./looks.stage.ts";

const q = new URLSearchParams(location.search);
const num = (name: string, otherwise: number) => (q.has(name) ? Number(q.get(name)) : otherwise);
const show = q.get("show") ?? "all";
const stage = await makeStage(document.getElementById("c") as HTMLCanvasElement);
const mats = makeMaterials();
mats.setAccent("#8a7dff");

/** What the page's own pen and light say, laid over whatever a document says. */
const said = { line: { color: q.get("line") ?? undefined, weight: q.has("weight") ? num("weight", 0) : undefined }, fill: { shade: q.has("shade") ? num("shade", 0) : undefined } };
const lookOf = (own?: object) => {
  const o = (own ?? {}) as { line?: object; fill?: object };
  return clampLook({ ...o, style: "outline", line: { ...o.line, ...JSON.parse(JSON.stringify(said.line)) }, fill: { ...o.fill, ...JSON.parse(JSON.stringify(said.fill)) } });
};

const written = import.meta.glob("../src/scene/objects/pets/figures/*.json", { eager: true, import: "default" }) as Record<string, unknown>;
const docs: CreatureDoc[] = Object.entries(written).sort(([a], [b]) => a.localeCompare(b)).map(([path, raw]) => {
  const { doc, fixed } = clampCreature(raw);
  if (fixed.length) console.info(path, fixed);
  return doc;
}).filter((d) => !q.has("only") || q.get("only")!.split(",").includes(d.id));

type Flier = { creature: Creature; home: [number, number, number]; phase: number; reach: number; walked: number; facing: number; next: number; still: boolean };
const fliers: Flier[] = [];
const MOVES: CreatureMove[] = ["wave", "cheer", "jump", "dance", "talk"];

function add(creature: Creature, home: [number, number, number], still: boolean, reach = 1): void {
  creature.group.position.set(...home);
  creature.group.rotation.y = num("turn", 0);
  stage.scene.add(creature.group);
  fliers.push({ creature, home, phase: fliers.length * 1.7, reach, walked: 0, facing: num("turn", 0), next: 2 + (fliers.length % 7), still });
}

// ?look=felt shows everyone in felt instead, and ?look=fill the flat fill without the line: what the line costs is the difference.
const worn = q.get("look") === "felt" ? FELT : q.get("look") === "fill" ? { materials: OUTLINE.materials, dress: () => {} } : OUTLINE;
const figure = (doc: CreatureDoc, phase: number) => makeCreature(doc, num("stage", 4), mats, { look: worn, lookDoc: lookOf(doc.look), phase });
const species = (q.get("species")?.split(",") ?? [...SPECIES]) as string[];

if (show === "ten" || show === "all") {
  species.forEach((s, col) => {
    const x = (col - (species.length - 1) / 2) * 1.1;
    add(makeCreature(s, num("stage", show === "all" ? 2 : 4), mats, { look: OUTLINE, lookDoc: lookOf(), phase: col * 1.7 }), [x, 0, show === "all" ? 3.2 : 0], true);
    if (q.has("felt")) add(makeCreature(s, num("stage", 4), mats, { look: FELT, phase: col * 1.7 }), [x, 0, -1.6], true);
  });
}
if (show === "crowd" || show === "all") {
  const sheet = q.has("sheet");
  const cols = sheet ? 8 : Math.ceil(docs.length / 3);
  docs.forEach((doc, i) => {
    const [col, row] = [i % cols, Math.floor(i / cols)];
    const x = (col - (Math.min(cols, docs.length) - 1) / 2 + (sheet ? 0 : (row % 2) * 0.35)) * (sheet ? 1.5 : 1.45);
    add(figure(doc, i * 1.3), sheet ? [x, 0, (0.5 - row) * 2.6] : [x, 0.5 + row * 1.25 + (col % 2) * 0.3, -row * 1.6], sheet);
  });
}
if (show === "hundred") {
  // A crowd as it gathers in the air: in arcs round a middle, near and far, large and small, one over another.
  const count = num("count", 100);
  const rand = (i: number, k: number) => {
    const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  for (let i = 0; i < count; i++) {
    const pick = Math.floor(rand(i, 1) * (docs.length + species.length * 0.6));
    const creature = pick < docs.length ? figure(docs[pick]!, i * 0.7) : makeCreature(species[(pick - docs.length) % species.length]!, 4, mats, { look: worn, lookDoc: lookOf(), phase: i * 0.7 });
    const ring = 1.6 + Math.floor(rand(i, 2) * 4) * 1.7 + rand(i, 3) * 1.2;
    const angle = (i / count) * Math.PI * 2 * 7.3 + rand(i, 4) * 0.5;
    creature.group.scale.setScalar(0.7 + rand(i, 5) ** 2 * 1.9);
    add(creature, [Math.cos(angle) * ring * 1.62, 4.4 + Math.sin(angle) * ring * 0.78, -ring * 0.9 + rand(i, 6) * 4], false, 0.6);
  }
}

const many = show === "hundred";
const sheet = q.has("sheet");
stage.frame(num("far", many ? 21 : show === "ten" ? 13.5 : sheet ? 15 : 14), num("y", many ? 0.16 : sheet ? 0.5 : 0.3), num("fov", 30), many ? 4.4 : show === "ten" || sheet ? 0.45 : 1.5);
const pace = num("pace", 0);
const freeze = q.get("t");

/** A figure of the crowd drifts round its place on a slow path of its own, turns the way it goes, and now and then does something. */
function drift(f: Flier, t: number, dt: number): void {
  const at = (s: number): [number, number, number] => [
    f.home[0] + Math.sin(s * 0.31 + f.phase) * 0.55 * f.reach,
    f.home[1] + Math.sin(s * 0.47 + f.phase * 1.9) * 0.22 * f.reach,
    f.home[2] + Math.cos(s * 0.23 + f.phase * 0.7) * 0.5 * f.reach,
  ];
  const [a, b] = [at(t), at(t + 0.05)];
  const [vx, vz] = [(b[0] - a[0]) / 0.05, (b[2] - a[2]) / 0.05];
  const speed = Math.hypot(vx, vz);
  f.creature.group.position.set(...a);
  // It looks where it is going, and half toward whoever looks at it.
  const want = Math.atan2(vx, vz + 0.35);
  const before = f.facing;
  f.facing += Math.atan2(Math.sin(want - f.facing), Math.cos(want - f.facing)) * Math.min(1, dt * 2.5);
  f.creature.group.rotation.y = f.facing;
  f.walked += speed * dt;
  if (t > f.next && !freeze) {
    f.creature.play(MOVES[Math.floor((t + f.phase) * 7) % MOVES.length]!, true);
    f.next = t + 5 + ((f.phase * 3) % 6);
  }
  f.creature.tick(t, { busy: false, hover: false, still: false, pace: Math.min(1, speed / 0.5), walked: f.walked, turn: dt > 0 ? (f.facing - before) / dt : 0, alt: 0 });
}

stage.run((now, dt) => {
  const t = freeze ? Number(freeze) : now;
  for (const f of fliers) {
    if (!f.still) {
      for (let k = freeze ? 40 : 0; k >= 0; k--) drift(f, t - k / 30, freeze ? 1 / 30 : dt);
      continue;
    }
    for (let k = freeze ? 40 : 0; k >= 0; k--) f.creature.tick(t - k / 30, { busy: q.has("busy"), hover: q.has("hover"), still: q.has("still"), pace, walked: (t - k / 30) * (0.55 + 0.7 * pace) * (pace > 0 ? 1 : 0), down: q.has("down") || show === "all" || sheet });
  }
  // For whoever measures: pictures a second, and what one picture took to draw.
  Object.assign(window, { __rate: stage.rate, __cost: stage.cost, __figures: fliers.length });
});
