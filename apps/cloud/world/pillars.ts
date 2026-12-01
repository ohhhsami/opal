// Pillars: a soft pearl tower with three lacquer bands in its colours, beads that climb round it, its name on a
// pill above, standing on a rounded plaza with a play mat before it and one behind. Flying into one fades it
// out: nothing is bumped into.
import * as THREE from "three";
import type { WorldPillar } from "@egg/schema/world";
import { accents, clamp, easeInOutCubic, hash } from "./config.ts";
import type { Billboard, Ctx } from "./ctx.ts";
import { pillTexture } from "./draw.ts";
import { GEO } from "./egg.ts";
import { YARD, onYard, plazaSize, plazaYaw, yardsOf } from "./plaza-layout.ts";
import { sheet, slab, tower } from "./shapes.ts";
import { showing } from "./standing.ts";
import { mats, pale, shared } from "./stuff.ts";

type Band = { mesh: THREE.Mesh; baseY: number; bob: number; speed: number; phase: number };
type Bead = { mesh: THREE.Mesh; angle: number; offset: number; speed: number; spin: number; size: number };
type Pillar = {
  data: WorldPillar; sig: string; group: THREE.Group; centre: THREE.Vector3;
  body: THREE.Mesh<THREE.BufferGeometry, THREE.Material>; skin: THREE.Material; trim: THREE.Group; bands: Band[]; beads: Bead[];
  crown: THREE.Mesh; label: Billboard; labelY: number; phase: number;
};

export type Pillars = {
  /** Makes the pillars drawn the ones given: new ones are built, changed ones rebuilt, the rest left as they are. */
  sync(list: WorldPillar[]): void;
  frame(dt: number, t: number): void;
};

/** A band is a fat ring that hugs the tower. One shape for all of them, scaled to each tower. */
const BAND = shared(new THREE.TorusGeometry(1, 0.05, 18, 72).rotateX(Math.PI / 2));
const LABEL_HEIGHT = 8.4;
/** The plaza's mat: how far its deeper edge shows round it, and how high its top lies. */
const PLAZA = { rim: 5.4, top: 0.9, square: 4.4 } as const;
/** A yard's play mat: how much larger than the pen it is, in the room's units, and its deeper rim larger again. */
const PEN = { grow: 0.2, rim: 0.5 } as const;
/** How high the top of a yard's play mat lies: what stands in a yard stands on this. */
export const YARD_TOP = PLAZA.top + 0.2;
let penSheetOf: THREE.BufferGeometry | null = null;
const penSheet = (): THREE.BufferGeometry => (penSheetOf ??= shared(sheet((YARD.pen.rx + PEN.grow) * YARD.scale, (YARD.pen.rz + PEN.grow * 0.8) * YARD.scale)));
const penMats = new Map<string, THREE.BufferGeometry>();
/** The play mat of a yard and the deeper edge under it: the same for every yard, so made once. */
function penMat(grow: number, thick: number): THREE.BufferGeometry {
  const key = `${grow}/${thick}`;
  let g = penMats.get(key);
  if (!g) penMats.set(key, (g = shared(slab((YARD.pen.rx + grow) * YARD.scale, (YARD.pen.rz + grow * 0.8) * YARD.scale, thick))));
  return g;
}

export function createPillars(ctx: Ctx, active: (cx: number, cz: number) => boolean): Pillars {
  const all = new Map<string, Pillar>();

  function build(p: WorldPillar, sig: string): Pillar {
    const c = accents(p.id);
    const group = new THREE.Group();
    group.position.set(p.x, p.y, p.z);

    // The plaza: a wide pale mat with a deeper edge, as the room's play mat is, in the pillar's colour. Shadows
    // fall on a sheet laid over each mat, so they are colour there as they are on the floor.
    const size = plazaSize(p.radius);
    const edge = new THREE.Mesh(slab(size.across + PLAZA.rim, size.along + PLAZA.rim, 0.5, PLAZA.square), mats.felt(pale(c.primary, 0.5)));
    edge.position.y = 0.02;
    const plaza = new THREE.Mesh(slab(size.across, size.along, 0.9, PLAZA.square), mats.felt(pale(c.primary, 0.8)));
    plaza.position.y = 0.1;
    const over = new THREE.Mesh(sheet(size.across, size.along, PLAZA.square), mats.shade());
    over.position.y = PLAZA.top + 0.03;
    over.receiveShadow = true;
    over.renderOrder = -9;
    for (const mesh of [edge, plaza, over]) mesh.rotation.y = plazaYaw(p);
    group.add(edge, plaza, over);
    // A play mat for each yard, in the pillar's second colour.
    for (const frame of yardsOf(p)) {
      const at = onYard(frame, YARD.pen.x, YARD.pen.z);
      const rim = new THREE.Mesh(penMat(PEN.rim, 0.34), mats.felt(pale(c.secondary, 0.3)));
      const mat = new THREE.Mesh(penMat(PEN.grow, 0.5), mats.felt(pale(c.secondary, 0.62)));
      const cover = new THREE.Mesh(penSheet(), mats.shade());
      cover.receiveShadow = true;
      cover.renderOrder = -8;
      for (const [mesh, y] of [[rim, PLAZA.top - 0.3], [mat, PLAZA.top - 0.2], [cover, YARD_TOP + 0.03]] as const) {
        mesh.position.set(at.x - p.x, y, at.z - p.z);
        mesh.rotation.y = frame.yaw;
        group.add(mesh);
      }
    }

    // The tower is pearl of its own, so it alone can thin when the view passes through it.
    const skin = mats.pearl(c.primary, true);
    const body = new THREE.Mesh(tower(p.radius, p.height), skin);
    body.castShadow = true;
    group.add(body);

    const trim = new THREE.Group();
    const bands = [c.primary, c.secondary, c.tertiary].map((colour, i): Band => {
      const mesh = new THREE.Mesh(BAND, mats.tile(colour));
      // Wider up the tower than it stands out from it: a band, not a hoop.
      mesh.scale.set(p.radius * 1.004, p.radius * (2.1 - i * 0.35), p.radius * 1.004);
      mesh.position.y = p.height * (0.2 + i * 0.19);
      mesh.castShadow = true;
      trim.add(mesh);
      return { mesh, baseY: mesh.position.y, bob: 0.5 + i * 0.16, speed: 0.5 + i * 0.12, phase: i * 0.9 };
    });
    // Beads that climb round the tower and start again at the bottom.
    const count = clamp(Math.round(p.height / 12), 5, 9);
    const beads = Array.from({ length: count }, (_, i): Bead => {
      const mesh = new THREE.Mesh(GEO.sphere, i % 3 === 0 ? mats.shell : mats.tile([c.primary, c.secondary, c.tertiary][i % 3]!));
      mesh.castShadow = true;
      trim.add(mesh);
      return { mesh, angle: ((Math.PI * 2) / count) * i + Math.random(), offset: Math.random(), speed: 0.018 + Math.random() * 0.02, spin: 0.16 + Math.random() * 0.16, size: 1 + Math.random() * 0.9 };
    });
    const crown = new THREE.Mesh(GEO.sphere, mats.tile(c.primary));
    crown.scale.setScalar(Math.max(2.2, p.radius * 0.12));
    crown.castShadow = true;
    trim.add(crown);
    group.add(trim);

    const pill = pillTexture(p.title || "Pillar", c.primary, { under: `${p.tagCount} ${p.tagCount === 1 ? "topic" : "topics"}`, size: 64 });
    const label = ctx.billboard(pill.texture, (LABEL_HEIGHT * pill.width) / pill.height, LABEL_HEIGHT, { fog: true, order: 10 });
    const labelY = p.height + 13.5;
    label.position.y = labelY;
    group.add(label);

    // Clicking a pillar does nothing, but it does stand in the way of what is behind it.
    ctx.pickables.add({ mesh: body, shown: () => showing(body) && skin.opacity > 0.18, pick: () => undefined });
    ctx.layers.pillars.add(group);
    return { data: p, sig, group, centre: new THREE.Vector3(p.x, p.y + p.height / 2, p.z), body, skin, trim, bands, beads, crown, label, labelY, phase: (hash(p.id) % 360) * 0.024 };
  }

  return {
    sync(list) {
      const seen = new Set<string>();
      for (const p of list) {
        seen.add(p.id);
        const sig = [p.x, p.y, p.z, p.radius, p.height, p.tagCount, p.title].join("|");
        const old = all.get(p.id);
        if (old?.sig === sig) { old.data = p; continue; }
        if (old) ctx.drop(old.group);
        all.set(p.id, build(p, sig));
      }
      for (const [id, old] of all) if (!seen.has(id)) { ctx.drop(old.group); all.delete(id); }
    },

    frame(_dt, t) {
      const eye = ctx.camera.position;
      for (const p of all.values()) {
        const { radius, height } = p.data;
        const distance = p.centre.distanceTo(eye);
        // Level with the pillar and close to its axis, it thins to nothing.
        const level = eye.y >= p.data.y - 6 && eye.y <= p.data.y + height + 30;
        const through = level ? easeInOutCubic(clamp((Math.hypot(eye.x - p.centre.x, eye.z - p.centre.z) - radius * 1.02) / Math.max(1, radius * 0.9), 0, 1)) : 1;
        p.skin.opacity = through;
        p.body.visible = through > 0.02;
        p.body.castShadow = through > 0.5;
        p.trim.visible = through > 0.6;
        const here = active(p.data.cx, p.data.cz);
        p.label.material.opacity = (here ? 0.3 + ctx.fadeAt(distance) * 0.7 : 0.4) * through;
        p.label.position.y = p.labelY + Math.sin(t * 0.7 + p.phase) * 0.5;
        if (!p.trim.visible || distance > 900) continue;

        for (const band of p.bands) band.mesh.position.y = band.baseY + Math.sin(t * band.speed + band.phase + p.phase) * band.bob;
        p.crown.position.y = height + 4.6 + Math.sin(t * 0.9 + p.phase) * 0.9;
        for (const bead of p.beads) {
          const up = (bead.offset + t * bead.speed) % 1;
          const angle = bead.angle + t * bead.spin;
          // A bead grows from nothing at the foot and goes to nothing at the top, so it never pops.
          const size = bead.size * Math.sin(Math.PI * up) ** 0.5;
          bead.mesh.position.set(Math.cos(angle) * (radius + 3.2), 3 + up * (height - 4), Math.sin(angle) * (radius + 3.2));
          bead.mesh.scale.setScalar(Math.max(0.001, size));
        }
      }
    },
  };
}
