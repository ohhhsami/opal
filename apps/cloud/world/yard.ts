// One yard of a plaza and the hatchlings who live in it. Their life is the room's own (packages/shell life): they
// play in the pen, and the pen has a game of the moment (catch, tag, football, follow the leader); they bounce on the
// pad; those who tire sleep on the bean bags; those who are talking sit round a table and take turns; the
// grown ones fly over it all. This draws what that life says, with the room's furniture, at the size of the world.
import * as THREE from "three";
import { ease, hash } from "./config.ts";
import type { Ctx } from "./ctx.ts";
import { castOf } from "./creatures.ts";
import { BAG, BALL_R, GEO, Life, OUTLINE, bagGeometry, bagsOf, makeCreature, type Pet, type Resident, type Table } from "./egg.ts";
import type { IconName } from "./icon-paths.ts";
import { PRETEND, makeBubble, type OwnBubble } from "./bubbles.ts";
import { YARD, onYard, type YardFrame } from "./plaza-layout.ts";
import { sculptAhead, sculpted } from "./sculpting.ts";
import { slab } from "./shapes.ts";
import { mats, shared } from "./stuff.ts";

/** The room's furniture, in the room's own units. One of each shape for every yard. */
const SACK = shared(bagGeometry());
const PAD = { base: shared(new THREE.CylinderGeometry(1, 1, 0.07, 56)), top: shared(new THREE.CylinderGeometry(0.8, 0.8, 0.02, 56)) };
const TABLE = {
  round: shared(new THREE.CylinderGeometry(1, 1, 0.045, 56)), square: shared(slab(0.94, 0.94, 0.05)),
  stem: shared(new THREE.CylinderGeometry(0.045, 0.06, 0.26, 20)), foot: shared(new THREE.CylinderGeometry(0.19, 0.21, 0.03, 40)), cup: shared(new THREE.CylinderGeometry(0.034, 0.028, 0.055, 20)),
};
const LOOKS = ["#ff7a2f", "#21c26b", "#f2489b", "#8c5cf5", "#f7b52c", "#14b8b0", "#f0464f", "#4d6bfa"];
/** How grown each of a yard's ten is, in the order they come as the yard fills: 3 and 4 have wings. */
const STAGES = [2, 4, 1, 2, 3, 2, 1, 2, 1, 3] as const;
/** A hatchling in company is a little smaller than one alone, as in the room. */
const SIZE = 0.9;
/** Seconds between changes of who is talking to whom and who has gone to bed. */
const CHANGE = [38, 74] as const;
/** What is said round a table: faces and small things, drawn. */
const SAID: IconName[] = ["smile", "laugh", "chat", "idea", "think", "love", "wow", "dots", "eyes", "cheer"];
const DREAMS = 3;
/** Further than this from the view, a yard is not drawn. */
const UNSEEN = 560;

type One = { id: string; species: string; stage: number; pet: Pet; group: THREE.Group; heading: number; turn: number; shown: number; bubble: OwnBubble | null; spoke: boolean; dreams: THREE.Mesh[] };
type Laid = { group: THREE.Group; grown: number };

export type Yard = {
  /** How many of its ten are about. */
  fill(count: number): void;
  step(dt: number, t: number): void;
  dispose(): void;
};

export function makeYard(ctx: Ctx, key: string, frame: YardFrame, top: number): Yard {
  const seed = hash(key);
  const rand = (() => { let a = seed || 1; return () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296); })();
  const life = new Life(seed % 9973);
  life.setReach(YARD.reach);
  // Each yard starts on a game of its own, so two side by side are not doing the same thing.
  life.play((["catch", "tag", "football", "train"] as const)[seed % 4]!, 60 + rand() * 80);

  const root = new THREE.Group();
  root.position.set(frame.x, top, frame.z);
  root.rotation.y = frame.yaw;
  // Mirrored left to right (plaza-layout.ts): the room's plan and everyone in it, as in a looking glass.
  root.scale.set(-YARD.scale, YARD.scale, YARD.scale);
  ctx.layers.visitors.add(root);

  const part = (geometry: THREE.BufferGeometry, material: THREE.Material, into: THREE.Object3D, shadow = true): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = shadow;
    into.add(mesh);
    return mesh;
  };

  // The furniture: a springy pad and a ball in the pen, bean bags behind it.
  const { pad } = life.areas;
  const spring = new THREE.Group();
  spring.position.set(pad.x, 0, pad.z);
  spring.scale.set(pad.r, 1, pad.r);
  part(PAD.base, mats.tile("#14b8b0"), spring).position.y = 0.06;
  part(PAD.top, mats.felt("#eafffb"), spring, false).position.y = 0.1;
  const ball = part(GEO.sphere, mats.tile(LOOKS[(seed >> 3) % LOOKS.length]!), root);
  ball.scale.setScalar(BALL_R);
  part(GEO.band, mats.glyph, ball, false).scale.setScalar(0.93);
  // As many bean bags as the room has at most; the life says how many are out and where each lies.
  const bags = new THREE.Group();
  for (let k = 0; k < BAG.max; k++) part(SACK, mats.sack(LOOKS[((seed >> 5) + k * 3) % LOOKS.length]!), bags).visible = false;
  root.add(spring, bags);

  const tables = new Map<string, Laid>();
  function table(t: Table): Laid {
    const group = new THREE.Group();
    group.position.set(t.x, 0, t.z);
    const face = mats.tile(LOOKS[t.look % LOOKS.length]!);
    part(TABLE.foot, mats.felt("#fff3dc"), group).position.y = 0.015;
    part(TABLE.stem, mats.felt("#fff3dc"), group).position.y = 0.15;
    const board = part(t.look % 2 ? TABLE.round : TABLE.square, face, group);
    board.position.y = t.look % 2 ? 0.3 : 0.275;
    board.scale.set(t.r, 1, t.r);
    part(TABLE.cup, mats.glyph, group, false).position.set(t.r * 0.3, 0.352, t.r * 0.2);
    part(TABLE.cup, mats.glyph, group, false).position.set(-t.r * 0.35, 0.352, -t.r * 0.1);
    group.scale.setScalar(0.0001);
    root.add(group);
    return { group, grown: 0 };
  }

  // The ten who may live here, every one different: two in three a figure, the rest the ten and the Monsters.
  const cast = STAGES.map((stage, i) => ({ id: `${key}-${i}`, species: castOf(seed, i, 2, 3), stage }));
  const here = new Map<string, One>();
  let wanted = 0;
  let asleep = new Set<string>();
  let talks: { id: string; who: string[] }[] = [];
  let changeAt = 0;
  let round = 0;

  function residents(): Resident[] {
    return cast.slice(0, wanted).map((c) => ({ id: c.id, want: asleep.has(c.id) ? "sleep" : "play", flies: c.stage >= 3 }));
  }

  /** Now and then: a few sit down to talk, someone goes to bed, the rest are let back to play. */
  function change(): void {
    round += 1;
    const walkers = cast.slice(0, wanted).filter((c) => c.stage < 3).map((c) => c.id).sort(() => rand() - 0.5);
    asleep = new Set(rand() < 0.7 ? walkers.splice(0, 1) : []);
    talks = [];
    // One table a yard: a second would stand off the plaza.
    if (walkers.length >= 2 && rand() < 0.86) talks.push({ id: `${key}-talk-${round}`, who: walkers.splice(0, Math.min(walkers.length, rand() < 0.5 ? 3 : 2)) });
    life.sync(residents());
    life.meet(talks);
    changeAt = life.t + CHANGE[0] + rand() * (CHANGE[1] - CHANGE[0]);
  }

  function add(c: (typeof cast)[number]): One {
    // In the world every body has the line, as the people flying over have (plan/38-figure-look.md).
    const pet = makeCreature(c.species, c.stage, mats, { phase: (hash(c.id) % 997) / 40, look: OUTLINE });
    const group = new THREE.Group();
    group.add(pet.group);
    group.scale.setScalar(0.0001);
    root.add(group);
    const dreams = Array.from({ length: c.stage < 3 ? DREAMS : 0 }, () => { const bead = part(GEO.sphere, mats.shell, root, false); bead.visible = false; return bead; });
    return { id: c.id, species: c.species, stage: c.stage, pet, group, heading: 0, turn: 0, shown: 0, bubble: null, spoke: false, dreams };
  }

  const world = new THREE.Vector3();
  return {
    fill(count) {
      const next = Math.max(0, Math.min(cast.length, Math.round(count)));
      if (next === wanted) return;
      const grew = next > wanted;
      wanted = next;
      // Whoever is asleep or talking and has left is forgotten; a yard filling up for the first time settles at once.
      asleep = new Set([...asleep].filter((id) => cast.slice(0, wanted).some((c) => c.id === id)));
      if (grew && changeAt === 0) change();
      else { life.sync(residents()); life.meet(talks); }
    },

    step(dt, t) {
      if (wanted > 0 && life.t >= changeAt) change();
      life.step(dt);
      // Too far to make out, the yard lives on unseen: nothing of it is drawn or posed.
      root.visible = Math.hypot(ctx.camera.position.x - frame.x, ctx.camera.position.z - frame.z) < UNSEEN;
      if (!root.visible) return;

      const b = life.ball;
      ball.position.set(b.x, b.y, b.z);
      ball.rotation.set(b.spin, b.roll, 0, "YXZ");
      const out = bagsOf(life.layout.nest);
      bags.children.forEach((bag, k) => {
        const at = out[k];
        bag.visible = !!at;
        if (!at) return;
        bag.position.set(at.x, 0, at.z);
        bag.rotation.y = at.turn;
        bag.scale.setScalar(at.size);
      });

      const laid = new Set(life.tables.map((tb) => tb.id));
      for (const tb of life.tables) if (!tables.has(tb.id)) tables.set(tb.id, table(tb));
      for (const [id, tb] of tables) {
        tb.grown += ((laid.has(id) ? 1 : 0) - tb.grown) * ease(dt, 7);
        tb.group.scale.setScalar(Math.max(0.0001, tb.grown));
        if (!laid.has(id) && tb.grown < 0.01) { root.remove(tb.group); tables.delete(id); }
      }

      for (const c of cast) {
        const at = life.pose(c.id);
        let one = here.get(c.id);
        if (!at && !one) continue;
        if (!one) {
          // One of a kind not sculpted yet comes when it is (sculpting.ts).
          if (!sculpted(c.species, c.stage)) { void sculptAhead(c.species, c.stage); continue; }
          here.set(c.id, (one = add(c)));
        }
        // One who comes grows from nothing; one who goes folds away to nothing and is then let go of.
        one.shown += ((at ? 1 : 0) - one.shown) * ease(dt, 6);
        if (!at) {
          one.group.scale.setScalar(Math.max(0.0001, SIZE * one.shown));
          if (one.shown < 0.01) {
            one.bubble?.dispose();
            for (const bead of one.dreams) root.remove(bead);
            root.remove(one.group);
            here.delete(c.id);
          }
          continue;
        }
        one.group.position.set(at.x, at.y, at.z);
        one.group.rotation.y = at.heading;
        one.group.scale.setScalar(Math.max(0.0001, SIZE * one.shown));
        // How fast it is turning, for one on the wing to bank into.
        const swung = ((at.heading - one.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        one.heading = at.heading;
        one.turn += ((dt > 0 ? Math.max(-6, Math.min(6, swung / dt)) : 0) - one.turn) * Math.min(1, dt * 8);
        const lift = one.pet.tick(t, { busy: false, hover: false, still: false, pace: at.pace, walked: at.walked, asleep: at.asleep, down: at.seated, air: at.y, turn: one.turn, alt: at.alt, talk: at.seated ? (at.talking ? 1 : 0) : undefined });

        // Asleep, small pearls drift up from it, one after another.
        one.dreams.forEach((bead, i) => {
          bead.visible = at.asleep > 0.6;
          if (!bead.visible) return;
          const u = (t * 0.3 + (hash(c.id) % 100) / 100 + i / DREAMS) % 1;
          bead.position.set(at.x + 0.16 + u * 0.2 + Math.sin(u * 7 + i) * 0.03, at.y + 0.42 + u * 0.55, at.z);
          bead.scale.setScalar(Math.max(0.0001, (0.022 + u * 0.04) * Math.sin(Math.PI * Math.min(1, u * 1.15)) * at.asleep));
        });

        // Its turn to speak at the table: a small bubble with a drawn face or thing in it.
        if (at.talking && !one.spoke) {
          one.bubble ??= makeBubble(ctx, LOOKS[hash(c.id) % LOOKS.length]!, PRETEND, 0);
          const icon = SAID[Math.floor(rand() * SAID.length)]!;
          one.bubble.show({ icon }, 1.25, { bounce: icon === "laugh" || icon === "cheer" || icon === "love" });
        }
        one.spoke = at.talking;
        if (one.bubble) {
          const p = onYard(frame, at.x, at.z);
          one.bubble.step(world.set(p.x, top + (at.y + lift + 0.98 * (c.stage > 1 ? 1 : 0.8)) * YARD.scale, p.z), dt, t, one.shown);
        }
      }
    },

    dispose() {
      for (const one of here.values()) one.bubble?.dispose();
      here.clear();
      tables.clear();
      // The hatchlings' sculptures and the furniture's shapes and materials are everyone's: only the yard itself goes.
      root.parent?.remove(root);
    },
  };
}
