// The scenery, in the room's own forms: clusters of faceted crystals, stacks of lacquer pebbles, felt arches and
// low pale hills, standing about between the plazas, and soft clouds that drift over and throw their shadows. All
// of it is laid out by arithmetic on where it stands, so the same world always has the same scenery. And the air.
import * as THREE from "three";
import { WORLD, type WorldPillar } from "@egg/schema/world";
import { createAir } from "./air.ts";
import { STYLE, hash } from "./config.ts";
import type { Ctx, Events } from "./ctx.ts";
import { GEO } from "./egg.ts";
import { plazaSize } from "./plaza-layout.ts";
import { mats, shared } from "./stuff.ts";

type Cloud = { piece: Scenery; group: THREE.Group; x: number; z: number; y: number; speed: number; phase: number };

/** Scenery stands on a grid this wide, each piece moved about inside its square. */
const GRID = 132;
/** How far from the middle of the pillars scenery is laid, and how much room a plaza is left. */
const REACH = 1150, CLEAR = 46;
const CRYSTAL = shared(new THREE.LatheGeometry([
  new THREE.Vector2(0.01, 0), new THREE.Vector2(0.24, 0.08),
  new THREE.Vector2(0.21, 0.72), new THREE.Vector2(0.001, 1),
], 5).toNonIndexed());
CRYSTAL.computeVertexNormals();
const ARCH = shared(new THREE.TorusGeometry(1, 0.17, 16, 40, Math.PI));
const FAR_ROUND = shared(new THREE.SphereGeometry(1, 10, 7));
const FAR_ARCH = shared(new THREE.TorusGeometry(1, 0.17, 5, 16, Math.PI));
type Scenery = { group: THREE.Group; low: boolean; parts: { mesh: THREE.Mesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry; shadow: boolean }[] };
function scenery(group: THREE.Group): Scenery {
  return { group, low: false, parts: group.children.map(child => {
    const mesh = child as THREE.Mesh;
    const near = mesh.geometry;
    return { mesh, near, far: near === GEO.sphere ? FAR_ROUND : near === ARCH ? FAR_ARCH : near, shadow: mesh.castShadow };
  }) };
}

function detailAt(piece: Scenery, eye: THREE.Vector3) {
  const d = piece.group.position.distanceToSquared(eye);
  piece.group.visible = d < (WORLD.fogFar + 90) ** 2;
  if (!piece.group.visible) return;
  const low = d > (piece.low ? 270 : 300) ** 2;
  if (low === piece.low) return;
  piece.low = low;
  for (const { mesh, near, far, shadow } of piece.parts) {
    mesh.geometry = low ? far : near;
    mesh.castShadow = shadow && !low;
  }
}
const CLOUDS = { count: 11, box: 1500, low: 165, high: 270 } as const;

/** A number from 0 to 1 that belongs to a name. */
const of = (name: string): number => (hash(name) % 10007) / 10007;
const colourOf = (name: string): string => STYLE.accents[hash(name) % STYLE.accents.length]!;

export function init(ctx: Ctx): void {
  const air = createAir(ctx);
  let laid: THREE.Group | null = null;
  let laidFor = "";
  const pieces: Scenery[] = [];
  /** Takes each piece back from sight. */
  const cleared: (() => void)[] = [];

  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, shadow = true): THREE.Mesh => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = shadow;
    return m;
  };

  /** Three cut crystal spires lean out of a common foot. */
  function crystals(key: string): THREE.Group {
    const group = new THREE.Group();
    group.name = "Crystal spires";
    const tall = 24 + of(`${key}-tall`) * 34;
    const colour = colourOf(key);
    for (const [side, height, lean] of [[0, 1, 0.08], [-0.14, 0.62, 0.34], [0.15, 0.48, -0.38]] as const) {
      const spire = mesh(CRYSTAL, side === 0 ? mats.pearl(colour) : mats.tile(colour));
      spire.scale.setScalar(tall * height);
      spire.position.x = tall * side;
      spire.rotation.z = lean;
      group.add(spire);
    }
    group.rotation.y = of(`${key}-turn`) * Math.PI * 2;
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
    const outer = mesh(ARCH, mats.fieldFelt(colour, 0.18));
    outer.scale.setScalar(wide);
    const inner = mesh(ARCH, mats.fieldFelt(colourOf(`${key}-inner`), 0.5));
    inner.scale.setScalar(wide * 0.66);
    group.add(outer, inner);
    group.rotation.y = of(`${key}-turn`) * Math.PI;
    return group;
  }

  /** A low pale hill: the top of a great soft ball sunk in the ground. */
  function hill(key: string): THREE.Group {
    const group = new THREE.Group();
    const wide = 44 + of(`${key}-wide`) * 52;
    const dome = mesh(GEO.sphere, mats.fieldFelt(colourOf(`${key}-colour`), 0.72), false);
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
    for (const clear of cleared.splice(0)) clear();
    if (laid) ctx.drop(laid);
    laid = new THREE.Group();
    pieces.length = 0;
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
      const piece = kind < 0.34 ? hill(key) : kind < 0.58 ? crystals(key) : kind < 0.86 ? stack(key) : arch(key);
      piece.position.set(x, 0, z);
      laid.add(piece);
      pieces.push(scenery(piece));
      // Before a card being read, it thins away (sight.ts).
      cleared.push(ctx.use.sight.add({ root: piece, box: new THREE.Box3().setFromObject(piece) }));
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
    ctx.use.sight.add({ root: group, ball: { at: group.position, radius: size * 2.2 } });
    return { group, piece: scenery(group), x: of(`${key}-x`) * CLOUDS.box, z: of(`${key}-z`) * CLOUDS.box, y: CLOUDS.low + of(`${key}-y`) * (CLOUDS.high - CLOUDS.low), speed: 2.2 + of(`${key}-speed`) * 2.4, phase: of(`${key}-phase`) * 6.3 };
  });
  const wrap = (v: number, round: number): number => round + ((((v - round) % CLOUDS.box) + CLOUDS.box * 1.5) % CLOUDS.box) - CLOUDS.box / 2;

  ctx.frame((dt, t) => {
    air.frame(dt);
    const me = ctx.me.pos;
    for (const piece of pieces) detailAt(piece, ctx.camera.position);
    for (const cloud of clouds) {
      cloud.group.position.set(wrap(cloud.x + t * cloud.speed, me.x), cloud.y + Math.sin(t * 0.21 + cloud.phase) * 4, wrap(cloud.z + t * cloud.speed * 0.3, me.z));
      detailAt(cloud.piece, ctx.camera.position);
    }
  });
}
