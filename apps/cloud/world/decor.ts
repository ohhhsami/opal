// The scenery, in the room's own forms: great pearl eggs in felt nests, stacks of lacquer pebbles, felt arches and
// low pale hills, standing about between the plazas, and soft clouds that drift over and throw their shadows. All
// of it is laid out by arithmetic on where it stands, so the same world always has the same scenery. And the air.
import * as THREE from "three";
import type { WorldPillar } from "@egg/schema/world";
import { createAir } from "./air.ts";
import { STYLE, hash } from "./config.ts";
import type { Ctx, Events } from "./ctx.ts";
import { GEO } from "./egg.ts";
import { plazaSize } from "./plaza-layout.ts";
import { mats, pale, shared } from "./stuff.ts";

type Rocking = { group: THREE.Group; phase: number; by: number };
type Cloud = { group: THREE.Group; x: number; z: number; y: number; speed: number; phase: number };

/** Scenery stands on a grid this wide, each piece moved about inside its square. */
const GRID = 132;
/** How far from the middle of the pillars scenery is laid, and how much room a plaza is left. */
const REACH = 1150, CLEAR = 46;
const NEST = shared(new THREE.TorusGeometry(1, 0.3, 16, 48).rotateX(Math.PI / 2));
const ARCH = shared(new THREE.TorusGeometry(1, 0.17, 16, 40, Math.PI));
const CLOUDS = { count: 11, box: 1500, low: 165, high: 270 } as const;

/** A number from 0 to 1 that belongs to a name. */
const of = (name: string): number => (hash(name) % 10007) / 10007;
const colourOf = (name: string): string => STYLE.accents[hash(name) % STYLE.accents.length]!;

export function init(ctx: Ctx): void {
  const air = createAir(ctx);
  const rocking: Rocking[] = [];
  let laid: THREE.Group | null = null;
  let laidFor = "";

  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, shadow = true): THREE.Mesh => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = shadow;
    return m;
  };

  /** A great pearl egg sat in a felt nest. It rocks a little. */
  function egg(key: string): THREE.Group {
    const group = new THREE.Group();
    const tall = 24 + of(`${key}-tall`) * 34;
    const colour = colourOf(`${key}-nest`);
    const rock = new THREE.Group();
    const shell = mesh(GEO.egg, of(`${key}-pearl`) < 0.7 ? mats.shell : mats.pearl(colour));
    shell.scale.setScalar(tall);
    shell.position.y = tall * 0.1;
    rock.add(shell);
    const nest = mesh(NEST, mats.felt(pale(colour, 0.12)));
    nest.scale.set(tall * 0.36, tall * 0.3, tall * 0.36);
    nest.position.y = tall * 0.085;
    group.add(rock, nest);
    rocking.push({ group: rock, phase: of(`${key}-phase`) * 6.3, by: 0.035 });
    return group;
  }

  /** Lacquer pebbles piled up, the largest lowest, a pearl one on top. */
  function stack(key: string): THREE.Group {
    const group = new THREE.Group();
    let y = 0;
    const count = 2 + Math.floor(of(`${key}-count`) * 3);
    for (let i = 0; i < count; i += 1) {
      const wide = (9.5 - i * 2.1) * (0.8 + of(`${key}-wide`) * 0.6);
      const tall = wide * (0.5 + of(`${key}-tall-${i}`) * 0.16);
      const pebble = mesh(GEO.sphere, i === count - 1 ? mats.shell : mats.tile(colourOf(`${key}-colour-${i}`)));
      pebble.scale.set(wide, tall, wide * (0.9 + of(`${key}-deep-${i}`) * 0.2));
      pebble.position.set((of(`${key}-x-${i}`) - 0.5) * wide * 0.2, y + tall * 0.9, (of(`${key}-z-${i}`) - 0.5) * wide * 0.2);
      y += tall * 1.72;
      group.add(pebble);
    }
    return group;
  }

  /** A felt arch standing on the ground, large enough to fly through. */
  function arch(key: string): THREE.Group {
    const group = new THREE.Group();
    const wide = 20 + of(`${key}-wide`) * 16;
    const colour = colourOf(`${key}-colour`);
    const outer = mesh(ARCH, mats.felt(pale(colour, 0.18)));
    outer.scale.setScalar(wide);
    const inner = mesh(ARCH, mats.felt(pale(colourOf(`${key}-inner`), 0.5)));
    inner.scale.setScalar(wide * 0.66);
    group.add(outer, inner);
    group.rotation.y = of(`${key}-turn`) * Math.PI;
    return group;
  }

  /** A low pale hill: the top of a great soft ball sunk in the ground. */
  function hill(key: string): THREE.Group {
    const group = new THREE.Group();
    const wide = 44 + of(`${key}-wide`) * 52;
    const dome = mesh(GEO.sphere, mats.felt(pale(colourOf(`${key}-colour`), 0.72)), false);
    dome.scale.set(wide, wide * (0.22 + of(`${key}-tall`) * 0.16), wide * (0.7 + of(`${key}-deep`) * 0.5));
    dome.position.y = -dome.scale.y * 0.18;
    group.add(dome);
    return group;
  }

  function lay({ pillars }: Events["land"]): void {
    if (pillars.length === 0) return;
    const sig = pillars.map((p: WorldPillar) => `${p.id}:${Math.round(p.x)}:${Math.round(p.z)}`).sort().join("|");
    if (sig === laidFor) return;
    laidFor = sig;
    if (laid) ctx.drop(laid);
    rocking.length = 0;
    laid = new THREE.Group();
    const cx = pillars.reduce((sum, p) => sum + p.x, 0) / pillars.length, cz = pillars.reduce((sum, p) => sum + p.z, 0) / pillars.length;
    const span = Math.ceil(REACH / GRID);
    const gx = Math.round(cx / GRID), gz = Math.round(cz / GRID);
    for (let i = gx - span; i <= gx + span; i += 1) for (let j = gz - span; j <= gz + span; j += 1) {
      const key = `scene-${i}-${j}`;
      // About two squares in five hold something.
      if (of(`${key}-any`) > 0.42) continue;
      const x = (i + (of(`${key}-x`) - 0.5) * 0.7) * GRID, z = (j + (of(`${key}-z`) - 0.5) * 0.7) * GRID;
      if (Math.hypot(x - cx, z - cz) > REACH) continue;
      const kind = of(`${key}-kind`);
      const room = kind < 0.34 ? 70 : 22;
      if (pillars.some((p) => Math.hypot(p.x - x, p.z - z) < plazaSize(p.radius).along + CLEAR + room)) continue;
      const piece = kind < 0.34 ? hill(key) : kind < 0.58 ? egg(key) : kind < 0.86 ? stack(key) : arch(key);
      piece.position.set(x, 0, z);
      laid.add(piece);
    }
    ctx.layers.decor.add(laid);
  }
  ctx.on("land", lay);

  // Clouds: a few soft white heaps of felt, kept round the person as they go, each drifting on the same slow wind.
  const clouds = Array.from({ length: CLOUDS.count }, (_, n): Cloud => {
    const group = new THREE.Group();
    const key = `cloud-${n}`;
    const size = 16 + of(`${key}-size`) * 20;
    const puffs = 4 + Math.floor(of(`${key}-puffs`) * 3);
    for (let i = 0; i < puffs; i += 1) {
      const puff = new THREE.Mesh(GEO.sphere, mats.cloud());
      const r = size * (0.55 + of(`${key}-r-${i}`) * 0.5) * (1 - Math.abs(i - (puffs - 1) / 2) / puffs);
      puff.scale.set(r, r * 0.74, r * 0.9);
      puff.position.set((i - (puffs - 1) / 2) * size * 0.62, (of(`${key}-y-${i}`) - 0.3) * size * 0.3, (of(`${key}-z-${i}`) - 0.5) * size * 0.5);
      puff.castShadow = true;
      group.add(puff);
    }
    ctx.layers.decor.add(group);
    return { group, x: of(`${key}-x`) * CLOUDS.box, z: of(`${key}-z`) * CLOUDS.box, y: CLOUDS.low + of(`${key}-y`) * (CLOUDS.high - CLOUDS.low), speed: 2.2 + of(`${key}-speed`) * 2.4, phase: of(`${key}-phase`) * 6.3 };
  });
  const wrap = (v: number, round: number): number => round + ((((v - round) % CLOUDS.box) + CLOUDS.box * 1.5) % CLOUDS.box) - CLOUDS.box / 2;

  ctx.frame((dt, t) => {
    air.frame(dt);
    for (const r of rocking) r.group.rotation.set(Math.sin(t * 0.5 + r.phase) * r.by, 0, Math.sin(t * 0.37 + r.phase * 1.3) * r.by);
    const me = ctx.me.pos;
    for (const cloud of clouds) {
      cloud.group.position.set(wrap(cloud.x + t * cloud.speed, me.x), cloud.y + Math.sin(t * 0.21 + cloud.phase) * 4, wrap(cloud.z + t * cloud.speed * 0.3, me.z));
    }
  });
}
