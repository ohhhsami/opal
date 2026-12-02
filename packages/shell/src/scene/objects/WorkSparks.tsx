// Draws the bits that come off the hatchlings' work (sparks.ts): one object for the whole room, a bit per
// instance, unlit so they glow a little. It finds who is writing at a board and who is sat at a TV, where each
// stands and how each is built, and hands that to the numbers. Nobody at work: nothing drawn, no frames asked for.
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { abs, float, fwidth, instancedDynamicBufferAttribute, max, min, mix, smoothstep, step, uv, varying } from "three/tsl";
import { DynamicDrawUsage, InstancedBufferAttribute, Sprite, SpriteNodeMaterial } from "three/webgpu";
import type { Node } from "three/webgpu";
import type { Engine, SceneSnapshot } from "../../engine/engine.ts";
import { STAGES } from "../../types.ts";
import type { RoomObject } from "../../types.ts";
import { creaturesVersion, formOf, onCreatures, resolveCreature } from "./pets/packs.ts";
import { HEIGHT } from "./pets/rig.ts";
import { buildOf } from "./sparkHands.ts";
import type { Build } from "./sparkHands.ts";
import { buffers, BUDGET, fill, LONGEST, shareFor } from "./sparks.ts";
import type { Emitter } from "./sparks.ts";
import { ownColour, tintsFor } from "./sparkTints.ts";

/** The one object: a square that faces you for each bit, cut to a dash, a square or a plus sign where it is drawn. */
function build() {
  const data = buffers();
  const place = new InstancedBufferAttribute(data.place, 4).setUsage(DynamicDrawUsage);
  const paint = new InstancedBufferAttribute(data.paint, 4).setUsage(DynamicDrawUsage);
  const form = new InstancedBufferAttribute(data.form, 2).setUsage(DynamicDrawUsage);
  const given = <T extends "vec2" | "vec4">(a: InstancedBufferAttribute, type: T) => instancedDynamicBufferAttribute(a, type) as unknown as Node<T>;
  const at = given(place, "vec4");
  const tint = given(paint, "vec4");
  const how = given(form, "vec2");
  const colour = varying(tint.xyz);
  const shows = varying(tint.w);
  const shape = varying(how.x);
  // How far a point is from the middle, across and up, as a part of the bit's half width.
  const p = abs(uv().sub(0.5)).mul(2);
  const edge = fwidth(p.x).add(fwidth(p.y)).mul(0.5).max(0.001);
  const inside = (d: Node<"float">) => smoothstep(edge.negate(), edge, d.negate());
  const bar = float(0.3);
  const dash = inside(p.y.sub(bar));
  const plus = inside(min(p.x, p.y).sub(bar));
  const cut = mix(mix(dash, float(1), step(0.5, shape)), plus, step(1.5, shape));
  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false });
  material.positionNode = at.xyz;
  material.scaleNode = at.w;
  material.rotationNode = how.y;
  material.colorNode = colour;
  material.opacityNode = cut.mul(inside(max(p.x, p.y).sub(1))).mul(shows);
  material.fog = false;
  const sprite = new Sprite(material);
  sprite.count = 0;
  sprite.visible = false;
  sprite.frustumCulled = false;
  sprite.renderOrder = 6;
  return { data, place, paint, form, material, sprite };
}

/** The seed's own number, and the time its body keeps: as the hatchling drawn in the room has them. */
const numberOf = (seed: string): number => [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7);

/** How one hatchling is built where it matters for its hands, and the colour it mostly is. */
function describe(o: RoomObject): { build: Build; speed: number; own: string | null } | null {
  const stage = Math.max(0, STAGES.indexOf(o.stage ?? "hatched"));
  if (stage === 0) return null;
  // With no body chosen it is the one its seed gives, as the hatchling drawn in the room is.
  const form = formOf(resolveCreature(o.species, o.seed ?? o.id), stage);
  return {
    build: buildOf(form, form.sizes?.[stage - 1] ?? HEIGHT[stage]!),
    speed: form.tune?.speed ?? 1,
    own: ownColour(form.parts.map((p) => p.color)),
  };
}

export function WorkSparks({ engine, snap }: { engine: Engine; snap: SceneSnapshot }) {
  const made = useMemo(build, []);
  useEffect(() => () => made.material.dispose(), [made]);
  const s = useRef({ by: new Map<string, Emitter>(), list: [] as Emitter[], shown: 0, share: 1, look: "" });
  const creatures = useSyncExternalStore(onCreatures, creaturesVersion);
  const look = `${snap.accent}|${snap.dark}|${creatures}`;

  useFrame(({ clock }, delta) => {
    const v = s.current;
    const life = engine.living.life;
    const time = clock.elapsedTime;
    const room = engine.level === "room" && !engine.reduced;
    v.shown += ((room ? 1 : 0) - v.shown) * (engine.reduced ? 1 : 1 - Math.exp(-delta * 9));
    // A new accent, night or day, or a body made again: everyone at work is looked at afresh.
    if (v.look !== look) { v.look = look; v.by.clear(); v.list.length = 0; }

    let working = 0;
    for (let k = 0; k < snap.objects.length; k++) {
      const o = snap.objects[k]!;
      if (o.kind !== "hatchling") continue;
      const at = life.pose(o.id);
      // On its step at the board with its pen, or sat at its TV with its pad.
      const kind = !room || !at ? null : at.working && at.y > 0.05 ? "pen" : at.gaming ? "pad" : null;
      let e = v.by.get(o.id);
      if (!kind) { if (e && e.until === Infinity) e.until = time; continue; }
      if (!e || e.kind !== kind || e.until !== Infinity) {
        const who = describe(o);
        if (!who) continue;
        const seed = numberOf(o.seed ?? o.id);
        // Its first moments there it is still settling: getting its pen out, or folding its wings.
        const settle = o.stage === "flying" || o.stage === "soaring" ? 1.6 : 0.7;
        e = { kind, seed, phase: seed / 40, speed: who.speed, since: time + settle, until: Infinity, build: who.build, stand: { x: 0, y: 0, z: 0, heading: 0 }, board: { x: 0, y: 0, z: 0, w: 0, h: 0, lines: 0 }, tv: { x: 0, z: 0 }, tints: tintsFor(who.own, snap.accent, snap.dark, seed) };
        v.by.set(o.id, e);
        v.list = [...v.by.values()];
      }
      working++;
      e.stand.x = at!.x;
      e.stand.y = at!.y;
      e.stand.z = at!.z;
      e.stand.heading = at!.heading;
      if (kind === "pen") {
        const boards = life.layout.boards;
        for (let i = 0; i < boards.length; i++) {
          const b = boards[i]!;
          if (Math.abs(at!.x - b.x) > b.w / 2 + 0.1) continue;
          e.board.x = b.x; e.board.y = b.y; e.board.z = b.z; e.board.w = b.w; e.board.h = b.h;
          e.board.lines = snap.boards[i]?.length ?? 0;
        }
      } else {
        const tvs = life.layout.tvs;
        for (let i = 0; i < tvs.length; i++) if (Math.abs(tvs[i]!.seat.x - at!.x) < 0.2) { e.tv.x = tvs[i]!.x; e.tv.z = tvs[i]!.z; }
      }
    }
    // One whose last bits have gone is forgotten.
    for (let k = v.list.length - 1; k >= 0; k--) {
      const e = v.list[k]!;
      if (time <= e.until + LONGEST / e.speed + 0.2) continue;
      for (const [id, held] of v.by) if (held === e) v.by.delete(id);
      v.list.splice(k, 1);
    }
    if (!v.list.length) { made.sprite.visible = false; return; }

    v.share += (shareFor(working) - v.share) * Math.min(1, delta * 2);
    const n = v.shown > 0.01 ? fill(v.list, time, v.share, engine.camera.position, v.shown, made.data) : 0;
    made.sprite.count = n;
    made.sprite.visible = n > 0;
    if (!n) return;
    made.place.needsUpdate = made.paint.needsUpdate = made.form.needsUpdate = true;
    engine.touch(120);
  });

  return <primitive object={made.sprite} />;
}
