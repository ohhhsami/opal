import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group, Mesh } from "three/webgpu";
import type { Engine } from "../../engine/engine.ts";
import { LANES } from "../../engine/arrival.ts";
import type { ArrivalFrame } from "../../engine/arrival.ts";
import { GEO } from "./geometry.ts";
import type { Materials } from "./materials.ts";
import { makeStork } from "./pets/stork.ts";

/** The egg on the floor is the size of a hatchling's. */
const EGG = 0.44;

/**
 * One stork's visit, in its lane: it flies in with the egg in a sling and lets it fall into the pen, the egg
 * rocks, and it breaks in two as the hatchling pops out (`Roamer` grows it). The stork is sculpted the first
 * time this lane is used.
 */
function Lane({ lane, engine, mats }: { lane: number; engine: Engine; mats: Materials }) {
  const holder = useRef<Group>(null);
  const stork = useRef<ReturnType<typeof makeStork> | null>(null);
  const egg = useRef<Group>(null);
  const whole = useRef<Mesh>(null);
  const cap = useRef<Mesh>(null);
  const base = useRef<Mesh>(null);

  useFrame(() => {
    const now = performance.now();
    const a: { land: { x: number; z: number }; frame: ArrivalFrame } | undefined =
      engine.level === "room" ? engine.arriving(now).find((x) => engine.arrivals.get(x.object)?.lane === lane) : undefined;
    if (a && !stork.current && holder.current) {
      stork.current = makeStork(mats);
      holder.current.add(stork.current.group);
    }
    const s = stork.current;
    if (s) {
      s.group.visible = !!a && a.frame.stork.shown;
      if (a) s.pose(a.frame.stork);
    }
    const e = egg.current;
    if (!e) return;
    e.visible = !!a && (a.frame.egg.shown || (a.frame.shell > 0 && a.frame.shell < 1));
    if (!a || !e.visible) return;
    const f = a.frame;
    e.position.set(a.land.x, f.egg.y, a.land.z);
    e.rotation.z = f.egg.tilt;
    const sq = f.egg.squash;
    e.scale.set(EGG / Math.sqrt(sq), EGG * sq, EGG / Math.sqrt(sq));
    if (whole.current) whole.current.visible = f.egg.shown;
    // Broken: the cap springs up and tumbles off, the base tips the other way, and both are gone in a moment.
    const k = f.shell;
    const left = Math.max(0.0001, 1 - k * k);
    for (const [m, up, side, turn] of [[cap.current, 0.9, 0.5, -1.4], [base.current, 0, -0.18, 0.5]] as const) {
      if (!m) continue;
      m.visible = !f.egg.shown && k < 1;
      m.position.set(side * k, up * Math.sin(Math.PI * Math.min(1, k * 1.2)) + (up ? 0.58 : 0) * (1 - left), 0);
      m.rotation.z = turn * k;
      m.scale.setScalar(left);
    }
  });

  return (
    <group ref={holder}>
      <group ref={egg} visible={false}>
        <mesh ref={whole} geometry={GEO.egg} material={mats.shell} castShadow />
        <mesh ref={cap} geometry={GEO.shellCap} material={mats.shell} castShadow />
        <mesh ref={base} geometry={GEO.shellBase} material={mats.shell} castShadow />
      </group>
    </group>
  );
}

/**
 * New hatchlings' arrivals, while you are at home. Several can come at once, one stork to a lane, each with its
 * own place in the pen and its own height in the air, so they never meet. Skipped like any moment; folded away
 * with the room.
 */
export function Arrival({ engine, mats }: { engine: Engine; mats: Materials }) {
  return <>{LANES.map((_, k) => <Lane key={k} lane={k} engine={engine} mats={mats} />)}</>;
}
