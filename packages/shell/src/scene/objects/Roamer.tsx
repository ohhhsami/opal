import { useFrame } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef, useSyncExternalStore } from "react";
import type { Group, Mesh } from "three/webgpu";
import { Vector3 } from "three/webgpu";
import type { Engine } from "../../engine/engine.ts";
import { STAGES } from "../../types.ts";
import type { RoomObject } from "../../types.ts";
import { GEO } from "./geometry.ts";
import type { Materials } from "./materials.ts";
import { momentPose } from "./moments.ts";
import { makePet } from "./pets/pet.ts";
import { creaturesVersion, onCreatures, resolveCreature } from "./pets/packs.ts";
import { ROOM_SIZE } from "./sparkHands.ts";

const DREAMS = [0, 1, 2];
/** Hatchlings share the room with each other now, so each is a little smaller than one standing alone was. */
const SIZE = ROOM_SIZE;

/**
 * A hatchling in the room. Where it is and what it is doing come from the room's life: it runs about the pen,
 * sleeps in the nest, writes at the board when it has work. This draws it there, turned the way it is going.
 */
export function Roamer({ object, engine, mats }: { object: RoomObject; engine: Engine; mats: Materials }) {
  const group = useRef<Group>(null);
  const pool = useRef<Mesh>(null);
  const arrow = useRef<Mesh>(null);
  const badgeOffset = useMemo(() => new Vector3(), []);
  const dreams = useRef<Group>(null);
  const s = useRef({ scale: 0, lift: 0, heading: 0, turn: 0 });
  const seed = object.seed ?? object.id;
  const stage = Math.max(0, STAGES.indexOf(object.stage ?? "hatched"));
  // Each one keeps its own time, so a room of them never moves in step.
  const phase = useMemo(() => [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7) / 40, [seed]);
  // A made creature arriving, or written again, makes it again: until then it is its stand-in.
  const made = useSyncExternalStore(onCreatures, creaturesVersion);
  // With nothing chosen, or a body the page does not hold yet, it is the figure its seed gives, as everywhere it is drawn.
  const species = resolveCreature(object.species, seed).ref;
  // Opal has no body: at a table or in a phone booth it is an orb, and anywhere else it is not in the room.
  const orb = !!object.orb;
  const pet = useMemo(() => (orb || stage === 0 ? null : makePet(species, stage, mats, phase)), [orb, species, stage, mats, phase, made]);

  useFrame(({ clock, camera }, delta) => {
    const g = group.current;
    const at = engine.living.life.pose(object.id);
    if (!g || !at) return;
    const v = s.current;
    const pointed = engine.living.hover === object.id || engine.living.point === object.id;
    // Hatchlings live in the room and fold away when you travel into something. One that has come to the front to
    // talk to you is not in the room meanwhile.
    const shown = engine.level === "room" && !object.front && (!orb || at.seated || at.calling) ? 1 : 0;
    const k = engine.reduced ? 1 : 1 - Math.exp(-delta * 9);
    v.scale += (shown - v.scale) * k;
    v.lift += ((pointed ? 1 : 0) - v.lift) * k;
    if (Math.abs(shown - v.scale) > 0.002) engine.touch(120);

    const m = momentPose(engine, object.id, performance.now());
    // The orb hangs over its place at the table, and swells with its words on its turn.
    const said = orb && at.talking && !engine.reduced ? Math.abs(Math.sin(clock.elapsedTime * 7.3 + phase)) * Math.abs(Math.sin(clock.elapsedTime * 2.1)) : 0;
    const height = at.y + m.y + v.lift * 0.04 + (orb ? (at.calling ? 0.56 : 0.44) + (engine.reduced ? 0 : Math.sin(clock.elapsedTime * 1.5 + phase) * 0.02) : 0);
    g.position.set(at.x + m.dx, height, at.z);
    g.rotation.y = at.heading + m.spin;
    g.scale.setScalar(Math.max(0.0001, SIZE * v.scale * m.grow * (1 + v.lift * 0.04) * (1 + said * 0.14)));
    if (orb && v.scale > 0.01) engine.touch(120);
    g.visible = v.scale > 0.01 && m.grow > 0.001;
    // How fast it is turning, for one on the wing to bank into.
    const swung = ((at.heading - v.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    v.heading = at.heading;
    v.turn += ((delta > 0 ? Math.max(-6, Math.min(6, swung / delta)) : 0) - v.turn) * Math.min(1, delta * 8);
    // At a table it talks with its hands on its turn; at its TV it plays with the pad.
    const own = pet?.tick(clock.elapsedTime, { busy: false, working: at.working, hover: pointed, still: engine.reduced, pace: at.pace, walked: at.walked, asleep: at.asleep, down: at.seated || at.gaming, air: at.working ? 0 : at.y, turn: v.turn, alt: at.alt, talk: at.seated ? (at.talking ? 1 : 0) : undefined, gaming: at.gaming, call: at.calling ? (engine.living.calls.get(object.id)?.dir === "in" ? 0 : 1) : undefined }) ?? 0;

    // Keep the badge beside the animated head, even when the helper flies or turns away.
    if (arrow.current && pet) {
      const at = arrow.current.position.set(0, 1, 0);
      pet.anchors.head.localToWorld(at);
      badgeOffset.set(0.34, 0.08, 0.1).applyQuaternion(camera.quaternion);
      at.addScaledVector(badgeOffset, pet.height * g.scale.x);
      g.worldToLocal(at);
    }

    // What it leaves behind it comes off its body, wherever that is (trails/Trails.tsx).
    engine.living.lift.set(object.id, height + own * SIZE * v.scale);

    const p = pool.current;
    if (p) {
      p.position.set(at.x + m.dx, 0.014, at.z);
      p.scale.setScalar(0.62 * v.scale * m.shadow * Math.max(0.2, 1 - (height + own) * 0.55));
      // On the step at the board it has no shadow on the floor: the step has it.
      p.visible = v.scale > 0.01 && m.shadow > 0.01 && at.asleep < 0.5 && !at.working;
    }
    // Asleep, small pearls drift up from it, one after another.
    const d = dreams.current;
    if (d) {
      d.visible = g.visible && !!pet && at.asleep > 0.6 && !engine.reduced;
      d.position.set(at.x + 0.16, at.y + 0.42, at.z);
      if (d.visible) d.children.forEach((bead, i) => {
        const u = (clock.elapsedTime * 0.3 + phase + i / DREAMS.length) % 1;
        bead.position.set(u * 0.2 + Math.sin(u * 7 + i) * 0.03, u * 0.55, 0);
        bead.scale.setScalar((0.022 + u * 0.04) * Math.sin(Math.PI * Math.min(1, u * 1.15)) * at.asleep);
      });
    }
  });

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    engine.hover(object.id);
    if (engine.canvas) engine.canvas.style.cursor = "pointer";
  };
  const out = () => {
    if (engine.living.hover === object.id) engine.hover(null);
    if (engine.canvas) engine.canvas.style.cursor = "";
  };
  const pick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (engine.level === "room") engine.onPick?.(object.id);
  };

  return (
    <>
      <group ref={group} visible={false} onClick={pick} onPointerOver={over} onPointerOut={out}>
        {orb ? <mesh geometry={GEO.sphere} material={mats.orb} scale={0.19} castShadow /> : pet ? <primitive object={pet.group} /> : <mesh geometry={GEO.egg} material={mats.shell} scale={0.5} castShadow />}
        {object.dot ? <mesh ref={arrow} geometry={GEO.growthArrow} material={mats.tint} position={[0.22, 0.62, 0.1]} /> : null}
      </group>
      <group ref={dreams} visible={false}>
        {DREAMS.map((i) => <mesh key={i} geometry={GEO.sphere} material={mats.shell} />)}
      </group>
      <mesh ref={pool} visible={false} geometry={GEO.floor} material={mats.contact} renderOrder={1} />
    </>
  );
}
