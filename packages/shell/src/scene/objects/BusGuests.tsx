import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { Mesh, Vector3, type Group, type Material } from "three/webgpu";
import { BUS, ridersFor } from "../../engine/arrival.ts";
import type { Engine } from "../../engine/engine.ts";
import type { Materials } from "./materials.ts";
import { FIGURES } from "./pets/figures/index.ts";
import { makePet } from "./pets/pet.ts";

const FIGURE_IDS = Object.keys(FIGURES);

function makeGuest(species: string, mats: Materials, phase: number) {
  const pet = makePet(species, 1, mats, phase);
  const parts: { mesh: Mesh; original: Material; faded: Material; shadow: boolean }[] = [];
  const copies = new Map<Material, Material>();
  pet.group.traverse(node => {
    if (!(node instanceof Mesh) || Array.isArray(node.material)) return;
    const original = node.material;
    let faded = copies.get(original);
    if (!faded) {
      faded = original.clone();
      faded.transparent = true;
      faded.depthWrite = false;
      copies.set(original, faded);
    }
    parts.push({ mesh: node, original, faded, shadow: node.castShadow });
  });
  pet.group.scale.setScalar(0.88);
  let fading = false;
  return {
    pet,
    show(opacity: number) {
      if (fading !== (opacity < 1)) {
        fading = opacity < 1;
        for (const { mesh, original, faded, shadow } of parts) {
          mesh.material = fading ? faded : original;
          mesh.castShadow = !fading && shadow;
        }
      }
      if (fading) for (const [original, faded] of copies) faded.opacity = original.opacity * opacity;
    },
    dispose() {
      pet.group.removeFromParent();
      for (const material of copies.values()) material.dispose();
    },
  };
}

/** The first bus's visiting figures exist only in the scene. */
export function BusGuests({ engine, mats }: { engine: Engine; mats: Materials }) {
  const group = useRef<Group>(null);
  const visit = useRef<{ key: string | undefined; guests: ReturnType<typeof makeGuest>[] }>({ key: undefined, guests: [] });
  const projected = useRef(new Vector3());
  useEffect(() => () => { for (const guest of visit.current.guests) guest.dispose(); }, []);

  useFrame(({ clock }) => {
    const parent = group.current;
    if (!parent) return;
    const here = engine.arrivals.guests();
    const current = visit.current;
    if (current.key !== here?.key) {
      for (const guest of current.guests) guest.dispose();
      current.guests = [];
      current.key = here?.key;
    }
    parent.visible = engine.level === "room" && !!here;
    if (!here || !parent.visible) return;
    const i = current.guests.length;
    if (i < here.frames.length) {
      const seats = BUS.windows.length + 1;
      const index = ridersFor(here.key, seats + i + 1, FIGURE_IDS.length).at(-1)!;
      const guest = makeGuest(FIGURE_IDS[index]!, mats, i * 1.7);
      parent.add(guest.pet.group);
      current.guests.push(guest);
    }
    for (const [k, guest] of current.guests.entries()) {
      const f = here.frames[k]!;
      const body = guest.pet.group;
      const edge = Math.abs(projected.current.set(f.x, f.y + 0.3, f.z).project(engine.camera).x);
      const edgeOpacity = f.landed ? Math.max(0, Math.min(1, (1.05 - edge) / 0.3)) : 1;
      const opacity = Math.min(f.opacity, edgeOpacity);
      body.visible = opacity > 0.01;
      if (!body.visible) continue;
      guest.show(opacity);
      body.position.set(f.x, f.y, f.z);
      body.rotation.y = f.heading;
      guest.pet.tick(clock.elapsedTime, { busy: false, hover: false, still: false, pace: f.pace, walked: f.walked });
    }
  });

  return <group ref={group} />;
}
