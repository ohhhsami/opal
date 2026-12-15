import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { Group, type WebGPURenderer } from "three/webgpu";
import { ridersFor } from "../../engine/arrival.ts";
import type { Engine } from "../../engine/engine.ts";
import { arrivalIdle, FIGURE_IDS, FIRST_GUESTS, FIRST_SEATED, preloadArrivalFigures, preloadArrivalObject } from "./arrival-preload.ts";
import { BusGuests, makeGuest, type Guest } from "./BusGuests.tsx";
import { makeBus } from "./bus.ts";
import type { Bus } from "./bus.ts";
import type { Materials } from "./materials.ts";
import { makePet } from "./pets/pet.ts";
import type { Pet } from "./pets/pet.ts";

/** Riders are the size of a hatchling in the room, so the newcomer among them is one of them. */
const SIZE = 0.88;

function seated(species: string, mats: Materials, seat: number): Pet {
  const pet = makePet(species, 1, mats, seat * 1.7);
  pet.group.scale.setScalar(SIZE);
  pet.group.rotation.y = ((seat * 37) % 5 - 2) * 0.14;
  return pet;
}

/**
 * A newcomer's arrival, while you are at home: a bus drives in along the very back of the room with figures at
 * its windows, stops, and opens its door; the newcomers step off (`Roamer` draws each, where the engine has it)
 * and it drives away. The riders are other figures from Egg's list, different ones each visit, and stay aboard.
 * The bus and the first cast are ready offscreen. Later visits choose a fresh group for the seats.
 */
export function Arrival({ engine, mats, prepareCast, renderer }: { engine: Engine; mats: Materials; prepareCast: boolean; renderer: WebGPURenderer }) {
  const scene = useThree(state => state.scene);
  const holder = useRef<Group>(null);
  const bus = useRef<Bus | null>(null);
  const firstSeated = useRef<Pet[]>([]);
  const guests = useRef<Guest[]>([]);
  const riders = useRef<{ key: string; todo: number[]; pets: Pet[] }>({ key: "", todo: [], pets: [] });
  const shown = useRef(0);

  useEffect(() => {
    const stop = new AbortController();
    const { signal } = stop;
    let built: Bus | undefined;
    const cast = prepareCast ? preloadArrivalFigures(signal) : Promise.resolve();
    const prepare = async () => {
      await arrivalIdle();
      if (signal.aborted) return;
      built = makeBus(mats);
      await preloadArrivalObject(renderer, built.group, engine.camera, scene);
      if (signal.aborted) return;
      built.group.visible = false;
      holder.current?.add(built.group);
      bus.current = built;
      engine.arrivals.busReady = true;
      if (!prepareCast) return;

      await cast;
      const seatedGroup = new Group();
      for (const [i, species] of FIRST_SEATED.entries()) {
        await arrivalIdle();
        if (signal.aborted) return;
        const pet = seated(species, mats, i);
        firstSeated.current.push(pet);
        seatedGroup.add(pet.group);
      }
      await preloadArrivalObject(renderer, seatedGroup, engine.camera, scene);
      const guestsGroup = new Group();
      for (const [i, species] of FIRST_GUESTS.entries()) {
        await arrivalIdle();
        if (signal.aborted) return;
        const guest = makeGuest(species, mats, i * 1.7);
        guests.current.push(guest);
        guestsGroup.add(guest.pet.group);
      }
      await preloadArrivalObject(renderer, guestsGroup, engine.camera, scene);
      if (signal.aborted) return;
      for (const guest of guests.current) guest.show(0.5);
      await preloadArrivalObject(renderer, guestsGroup, engine.camera, scene);
      if (signal.aborted) return;
      for (const guest of guests.current) guest.show(1);
    };
    void prepare().catch(error => console.warn("Opal could not prepare the first arrival", error)).finally(() => {
      if (!signal.aborted) {
        engine.arrivals.busReady = true;
        engine.arrivals.firstBusReady = true;
      }
    });
    return () => {
      stop.abort();
      built?.group.removeFromParent();
      built?.dispose();
      if (bus.current && bus.current !== built) {
        bus.current.group.removeFromParent();
        bus.current.dispose();
      }
      bus.current = null;
      firstSeated.current = [];
      for (const guest of guests.current) guest.dispose();
      guests.current = [];
    };
  }, [engine, mats, prepareCast, renderer, scene]);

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
      const opening = here.firstBus && firstSeated.current.length === b.seats.length;
      const pets = opening ? firstSeated.current : [];
      for (const [i, pet] of pets.entries()) b.seats[i]!.add(pet.group);
      riders.current = { key: here.key, todo: opening ? [] : ridersFor(here.key, b.seats.length, FIGURE_IDS.length), pets };
    } else if (r.todo.length) {
      // One a frame, so a figure that has yet to be sculpted never holds up more than that.
      const seat = b.seats[r.pets.length]!;
      const pet = seated(FIGURE_IDS[r.todo.shift()!]!, mats, r.pets.length);
      seat.add(pet.group);
      r.pets.push(pet);
    }
    for (const pet of r.pets) pet.tick(clock.elapsedTime, { busy: false, hover: false, still: engine.reduced });
  });

  return <><group ref={holder} /><BusGuests engine={engine} some={guests} /></>;
}
