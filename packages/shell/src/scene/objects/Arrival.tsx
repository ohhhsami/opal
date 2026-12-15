import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import type { Group } from "three/webgpu";
import { ridersFor } from "../../engine/arrival.ts";
import type { Engine } from "../../engine/engine.ts";
import { BusGuests } from "./BusGuests.tsx";
import { makeBus } from "./bus.ts";
import type { Bus } from "./bus.ts";
import type { Materials } from "./materials.ts";
import { FIGURES } from "./pets/figures/index.ts";
import { makePet } from "./pets/pet.ts";
import type { Pet } from "./pets/pet.ts";

/** The figures a rider may be: all of Egg's own. */
const LIBRARY = Object.keys(FIGURES);
/** Riders are the size of a hatchling in the room, so the newcomer among them is one of them. */
const SIZE = 0.88;

/**
 * A newcomer's arrival, while you are at home: a bus drives in along the very back of the room with figures at
 * its windows, stops, and opens its door; the newcomers step off (`Roamer` draws each, where the engine has it)
 * and it drives away. The riders are other figures from Egg's list, different ones each visit, and stay aboard.
 * The bus is built the first time one comes; its riders are made one a frame, each sculpted once and shared.
 */
export function Arrival({ engine, mats }: { engine: Engine; mats: Materials }) {
  const holder = useRef<Group>(null);
  const bus = useRef<Bus | null>(null);
  const riders = useRef<{ key: string; todo: number[]; pets: Pet[] }>({ key: "", todo: [], pets: [] });
  const shown = useRef(0);
  useEffect(() => () => bus.current?.dispose(), []);

  useFrame(({ clock }, delta) => {
    const here = engine.arrivals.bus();
    if (here && !bus.current && holder.current) {
      bus.current = makeBus(mats);
      holder.current.add(bus.current.group);
    }
    const b = bus.current;
    if (!b) return;
    // It is part of the room: it folds away with it when you travel into something.
    const want = engine.level === "room" && here?.frame.shown ? 1 : 0;
    shown.current = here ? shown.current + (want - shown.current) * (engine.reduced ? 1 : 1 - Math.exp(-delta * 9)) : 0;
    b.group.visible = shown.current > 0.01;
    b.group.scale.setScalar(Math.max(0.0001, shown.current));
    const r = riders.current;
    if (!here) {
      // Gone: its riders leave their seats. Their sculptures are shared, and stay.
      if (r.key) for (const seat of b.seats) seat.clear();
      riders.current = { key: "", todo: [], pets: [] };
      return;
    }
    b.pose(here.frame);
    if (r.key !== here.key) {
      for (const seat of b.seats) seat.clear();
      riders.current = { key: here.key, todo: ridersFor(here.key, b.seats.length, LIBRARY.length), pets: [] };
    } else if (r.todo.length) {
      // One a frame, so a figure that has yet to be sculpted never holds up more than that.
      const seat = b.seats[r.pets.length]!;
      const pet = makePet(LIBRARY[r.todo.shift()!]!, 1, mats, r.pets.length * 1.7);
      pet.group.scale.setScalar(SIZE);
      // Each looks out at you, turned a little its own way.
      pet.group.rotation.y = ((r.pets.length * 37) % 5 - 2) * 0.14;
      seat.add(pet.group);
      r.pets.push(pet);
    }
    for (const pet of r.pets) pet.tick(clock.elapsedTime, { busy: false, hover: false, still: engine.reduced });
  });

  return <><group ref={holder} /><BusGuests engine={engine} mats={mats} /></>;
}
