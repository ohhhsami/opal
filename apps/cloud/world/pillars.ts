// Pillars: a soft pearl tower with three lacquer bands in its colours and its name on a
// pill above, standing on a rounded plaza with a play mat before it and one behind. Flying into one fades it
// out: nothing is bumped into.
import * as THREE from "three";
import type { WorldPillar } from "@egg/schema/world";
import { accents, clamp, easeInOutCubic, hash } from "./config.ts";
import type { Billboard, Ctx } from "./ctx.ts";
import { pillTexture } from "./draw.ts";
import { YARD, onYard, plazaSize, plazaYaw, yardsOf } from "./plaza-layout.ts";
import { sheet, slab, tower } from "./shapes.ts";
import { pillarPicture } from "./pillar-picture.ts";
import { showing } from "./standing.ts";
import { mats, shared } from "./stuff.ts";

type Band = { mesh: THREE.Mesh; baseY: number; bob: number; speed: number; phase: number };
type Pillar = {
  data: WorldPillar; sig: string; group: THREE.Group; centre: THREE.Vector3;
  detail: THREE.Group; ground: THREE.Mesh; picture: Billboard; body: THREE.Mesh<THREE.BufferGeometry, THREE.Material>; skin: THREE.Material; trim: THREE.Group; bands: Band[];
  label: Billboard; labelY: number; phase: number;
  /** How much of the tower and of its name shows: less while it stands before a card being read (sight.ts). */
  seen: number; labelSeen: number;
  /** Takes it back from sight. */
  clear: (() => void)[];
};

export type Pillars = {
  /** Makes the pillars drawn the ones given: new ones are built, changed ones rebuilt, the rest left as they are. */
  sync(list: WorldPillar[]): void;
  frame(dt: number, t: number): void;
};

/** A band is a fat ring that hugs the tower. One shape for all of them, scaled to each tower. */
const BAND = shared(new THREE.TorusGeometry(1, 0.05, 18, 72).rotateX(Math.PI / 2));
const FAR_GROUND = shared(new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2));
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
    const edge = new THREE.Mesh(slab(size.across + PLAZA.rim, size.along + PLAZA.rim, 0.5, PLAZA.square), mats.fieldFelt(c.primary, 0.5));
    edge.position.y = 0.02;
    const plaza = new THREE.Mesh(slab(size.across, size.along, 0.9, PLAZA.square), mats.fieldFelt(c.primary, 0.8));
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
      const rim = new THREE.Mesh(penMat(PEN.rim, 0.34), mats.fieldFelt(c.secondary, 0.3));
      const mat = new THREE.Mesh(penMat(PEN.grow, 0.5), mats.fieldFelt(c.secondary, 0.62));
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
    group.add(trim);

    const detail = new THREE.Group();
    detail.add(...group.children.slice());
    const picture = ctx.billboard(pillarPicture([c.primary, c.secondary, c.tertiary]), p.radius * 2, p.height, { fog: true });
    picture.position.y = p.height / 2;
    picture.material.depthWrite = true;
    picture.material.alphaTest = 0.35;
    picture.visible = false;
    const ground = new THREE.Mesh(FAR_GROUND, plaza.material);
    ground.scale.set(size.across, 1, size.along);
    ground.rotation.y = plazaYaw(p);
    ground.position.y = plaza.position.y;
    ground.visible = false;
    group.add(detail, picture, ground);
    ctx.pickables.add({ mesh: picture, shown: () => showing(picture), pick: () => undefined });

    const pill = pillTexture(p.title || "Pillar", c.primary, { under: `${p.tagCount} ${p.tagCount === 1 ? "topic" : "topics"}`, size: 64 });
    const label = ctx.billboard(pill.texture, (LABEL_HEIGHT * pill.width) / pill.height, LABEL_HEIGHT, { fog: true, order: 10 });
    const labelY = p.height + 13.5;
    label.position.y = labelY;
    group.add(label);

    // Clicking a pillar does nothing, but it does stand in the way of what is behind it.
    ctx.pickables.add({ mesh: body, shown: () => showing(body) && skin.opacity > 0.18, pick: () => undefined });
    ctx.layers.pillars.add(group);
    const pillar: Pillar = { data: p, sig, group, centre: new THREE.Vector3(p.x, p.y + p.height / 2, p.z), body, skin, trim, bands, label, labelY, detail, picture, ground, phase: (hash(p.id) % 360) * 0.024, seen: 1, labelSeen: 1, clear: [] };
    // Before a card being read, the tower and its name thin away, each by itself (sight.ts).
    const wide = (LABEL_HEIGHT * pill.width) / pill.height / 2;
    pillar.clear = [
      ctx.use.sight.add({ box: new THREE.Box3(new THREE.Vector3(p.x - p.radius, p.y, p.z - p.radius), new THREE.Vector3(p.x + p.radius, p.y + p.height, p.z + p.radius)), root: trim, fade: (shown) => { pillar.seen = shown; } }),
      ctx.use.sight.add({ box: new THREE.Box3(new THREE.Vector3(p.x - wide, p.y + labelY - LABEL_HEIGHT / 2 - 0.5, p.z - wide), new THREE.Vector3(p.x + wide, p.y + labelY + LABEL_HEIGHT / 2 + 0.5, p.z + wide)), fade: (shown) => { pillar.labelSeen = shown; } }),
    ];
    return pillar;
  }

  function drop(old: Pillar): void {
    for (const clear of old.clear) clear();
    ctx.drop(old.group);
  }

  return {
    sync(list) {
      const seen = new Set<string>();
      for (const p of list) {
        seen.add(p.id);
        const sig = [p.x, p.y, p.z, p.radius, p.height, p.tagCount, p.title].join("|");
        const old = all.get(p.id);
        if (old?.sig === sig) { old.data = p; continue; }
        if (old) drop(old);
        all.set(p.id, build(p, sig));
      }
      for (const [id, old] of all) if (!seen.has(id)) { drop(old); all.delete(id); }
    },

    frame(_dt, t) {
      const eye = ctx.camera.position;
      for (const p of all.values()) {
        const { radius, height } = p.data;
        const distance = p.centre.distanceTo(eye);
        const fade = ctx.fadeAt(distance);
        p.group.visible = fade > 0;
        if (!p.group.visible) continue;
        p.detail.visible = distance < (p.detail.visible ? 460 : 410);
        p.picture.visible = p.ground.visible = !p.detail.visible;
        p.label.material.opacity = (active(p.data.cx, p.data.cz) ? 1 : 0.56) * fade * p.labelSeen;
        if (!p.detail.visible) continue;
        // Level with the pillar and close to its axis, it thins to nothing.
        const level = eye.y >= p.data.y - 6 && eye.y <= p.data.y + height + 30;
        const through = level ? easeInOutCubic(clamp((Math.hypot(eye.x - p.centre.x, eye.z - p.centre.z) - radius * 1.02) / Math.max(1, radius * 0.9), 0, 1)) : 1;
        const solid = through * p.seen;
        p.skin.opacity = solid;
        p.body.visible = solid > 0.02;
        p.body.castShadow = solid > 0.5;
        // Thinning before a card, it is drawn after the card, so it fades over it.
        p.body.renderOrder = p.seen < 1 ? 40 : 0;
        p.trim.visible = through > 0.6;
        p.label.material.opacity *= through;
        p.label.position.y = p.labelY + Math.sin(t * 0.7 + p.phase) * 0.5;
        if (!p.trim.visible || distance > 900) continue;

        for (const band of p.bands) band.mesh.position.y = band.baseY + Math.sin(t * band.speed + band.phase + p.phase) * band.bob;

      }
    },
  };
}
