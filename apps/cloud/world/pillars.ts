// Pillars: a see-through white cylinder with an outline, three hoops that bob, a ring over the top, a soft glow
// above that, lights rising through it and its name plate. Flying into one fades it out: nothing is bumped into.
import * as THREE from "three";
import type { WorldPillar } from "@egg/schema/world";
import { WORLD } from "@egg/schema/world";
import { plateTexture } from "./card-texture.ts";
import { STYLE, accents, clamp, easeInOutCubic, hash } from "./config.ts";
import type { Billboard, Ctx } from "./ctx.ts";
import { canvasOf, outlineOf, roundRect, textureOf } from "./draw.ts";
import { PILLAR_FAR, flat, glow, showing, type Flat } from "./standing.ts";

type Hoop = { mesh: Flat; baseY: number; bob: number; speed: number; phase: number; pulse: number };
type Mote = { angle: number; radius: number; offset: number; speed: number; spin: number };
type Pillar = {
  data: WorldPillar; sig: string; group: THREE.Group; detail: THREE.Group; centre: THREE.Vector3;
  body: Flat; outline: Flat; hoops: Hoop[]; cap: Flat; capY: number; crown: Billboard; crownSize: number; label: Billboard;
  flow: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>; motes: Mote[]; far: Billboard | null; phase: number;
};

export type Pillars = {
  /** Makes the pillars drawn the ones given: new ones are built, changed ones rebuilt, the rest left as they are. */
  sync(list: WorldPillar[]): void;
  frame(dt: number, t: number): void;
};

const farFaces = new Map<string, THREE.CanvasTexture>();
/** A flat drawing of a pillar, for one too far off to be worth its shapes. */
function farFace(primary: string, secondary: string): THREE.CanvasTexture {
  const key = `${primary}|${secondary}`;
  const kept = farFaces.get(key);
  if (kept) return kept;
  const width = 320;
  const height = 640;
  const { canvas, g } = canvasOf(width, height);
  const cx = width / 2;
  const bodyW = width * 0.28;
  const top = height * 0.14;
  const bodyH = height * 0.7;
  const capH = height * 0.065;
  const bandW = bodyW * 1.26;
  const light = g.createRadialGradient(cx, top + bodyH * 0.28, bodyW * 0.12, cx, top + bodyH * 0.28, width * 0.34);
  light.addColorStop(0, `${secondary}2d`);
  light.addColorStop(1, "rgba(255, 255, 255, 0)");
  g.fillStyle = light;
  g.beginPath();
  g.ellipse(cx, top + bodyH * 0.28, width * 0.26, height * 0.34, 0, 0, Math.PI * 2);
  g.fill();
  roundRect(g, cx - bodyW / 2, top, bodyW, bodyH, bodyW * 0.42);
  g.fillStyle = "rgba(255, 255, 255, 0.94)";
  g.fill();
  g.lineWidth = width * 0.028;
  g.strokeStyle = primary;
  g.stroke();
  g.fillStyle = primary;
  roundRect(g, cx - bodyW * 0.72, top - capH * 0.46, bodyW * 1.44, capH, capH * 0.48);
  g.fill();
  g.fillStyle = secondary;
  for (const at of [0.24, 0.48, 0.7]) { roundRect(g, cx - bandW / 2, top + bodyH * at, bandW, height * 0.032, height * 0.016); g.fill(); }
  g.fillStyle = `${secondary}66`;
  g.beginPath();
  g.ellipse(cx, top + bodyH * 0.12, bodyW * 0.72, height * 0.055, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = `${primary}55`;
  g.beginPath();
  g.ellipse(cx, top + bodyH + height * 0.018, bodyW * 0.92, height * 0.042, 0, 0, Math.PI * 2);
  g.fill();
  const texture = textureOf(canvas);
  farFaces.set(key, texture);
  return texture;
}

export function createPillars(ctx: Ctx, active: (cx: number, cz: number) => boolean): Pillars {
  const all = new Map<string, Pillar>();

  function build(p: WorldPillar, sig: string): Pillar {
    const c = accents(p.id);
    const group = new THREE.Group();
    group.position.set(p.x, p.y, p.z);
    const detail = new THREE.Group();
    group.add(detail);

    const shape = new THREE.CylinderGeometry(p.radius, p.radius * 1.08, p.height, 28, 1, false);
    const outline = outlineOf(shape, c.primary, 1.04);
    outline.position.y = p.height / 2;
    const body = flat(shape, STYLE.white, 0.88, { fog: true });
    body.position.y = p.height / 2;
    detail.add(outline, body);

    const hoops = [c.primary, c.secondary, c.tertiary].map((colour, i): Hoop => {
      const mesh = flat(new THREE.TorusGeometry(p.radius * (1.14 + i * 0.09), 0.34 + i * 0.02, 10, 40), colour, 0.86);
      mesh.rotation.x = Math.PI / 2;
      mesh.position.y = p.height * (0.22 + i * 0.2);
      detail.add(mesh);
      return { mesh, baseY: mesh.position.y, bob: 0.36 + i * 0.12, speed: 0.62 + i * 0.14, phase: i * 0.9, pulse: 0.018 + i * 0.008 };
    });

    const cap = flat(new THREE.TorusGeometry(p.radius * 1.16, Math.max(0.62, p.radius * 0.08), 12, 40), c.secondary, 0.82);
    cap.rotation.x = Math.PI / 2;
    cap.position.y = p.height + 2.4;
    detail.add(cap);

    // Lights that rise through the pillar and start again at the bottom.
    const count = clamp(Math.round(p.height / 5), 12, 28);
    const places = new Float32Array(count * 3);
    const motes = Array.from({ length: count }, (_, i): Mote => {
      const angle = ((Math.PI * 2) / count) * i + Math.random() * 0.45;
      const radius = p.radius * (0.42 + Math.random() * 0.38);
      const offset = Math.random();
      places.set([Math.cos(angle) * radius, offset * p.height, Math.sin(angle) * radius], i * 3);
      return { angle, radius, offset, speed: 0.08 + Math.random() * 0.16, spin: (Math.random() - 0.5) * 0.24 };
    });
    const at = new THREE.BufferAttribute(places, 3);
    at.setUsage(THREE.DynamicDrawUsage);
    const flow = new THREE.Points(
      new THREE.BufferGeometry().setAttribute("position", at),
      new THREE.PointsMaterial({ map: glow("rgba(255, 255, 255, 0.74)", c.secondary, `${c.primary}44`), size: 1.18, transparent: true, opacity: 0.52, alphaTest: 0.02, depthWrite: false, fog: false, sizeAttenuation: true, blending: THREE.AdditiveBlending }),
    );
    flow.position.y = 0.8;
    detail.add(flow);

    const crownSize = p.radius * 4.8;
    const crown = ctx.billboard(glow("rgba(255, 255, 255, 0.72)", c.primary, `${c.secondary}44`), crownSize, crownSize, { opacity: 0.24, order: 6 });
    crown.position.y = p.height + 6.4;
    const label = ctx.billboard(plateTexture(p.title || "Pillar", `${p.tagCount} ${p.tagCount === 1 ? "topic" : "topics"}`, c.primary), 25, 7.2, { fog: true, order: 10 });
    label.position.y = p.height + 15.2;
    detail.add(crown, label);

    // Clicking a pillar does nothing, but it does stand in the way of what is behind it.
    ctx.pickables.add({ mesh: body, shown: () => showing(body) && body.material.opacity > 0.18, pick: () => undefined });
    ctx.layers.pillars.add(group);
    return { data: p, sig, group, detail, centre: new THREE.Vector3(p.x, p.y + p.height / 2, p.z), body, outline, hoops, cap, capY: cap.position.y, crown, crownSize, label, flow, motes, far: null, phase: (hash(p.id) % 360) * 0.024 };
  }

  function farOf(p: Pillar): Billboard {
    const c = accents(p.data.id);
    const far = ctx.billboard(farFace(c.primary, c.secondary), Math.max(16, p.data.radius * 3), Math.max(44, p.data.height * 0.94), { opacity: 0.82, fog: true, order: 5 });
    far.position.y = p.data.height * 0.47;
    p.group.add(far);
    return far;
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
        const isFar = distance > PILLAR_FAR;
        if (isFar && !p.far) p.far = farOf(p);
        p.detail.visible = !isFar;
        if (p.far) p.far.visible = isFar;

        // Level with the pillar and close to its axis, it thins to nothing.
        const level = eye.y >= p.centre.y - 24 && eye.y <= p.centre.y + height + 36;
        const through = level ? easeInOutCubic(clamp((Math.hypot(eye.x - p.centre.x, eye.z - p.centre.z) - radius * 0.9) / Math.max(1, radius * 1.7), 0, 1)) : 1;
        const here = active(p.data.cx, p.data.cz);
        const fade = ctx.fadeAt(distance, WORLD.fogNear * 0.4);
        const mix = here ? 1 : 0.42;

        if (p.far && isFar) {
          p.far.position.y = height * 0.47 + Math.sin(t * 0.42 + p.phase) * 0.4;
          p.far.material.opacity = (here ? 0.34 + fade * 0.48 : 0.16 + fade * 0.22) * through;
          continue;
        }
        p.body.material.opacity = (0.28 + fade * 0.68) * mix * through;
        p.outline.material.opacity = (here ? 0.9 : 0.42) * fade * through;
        for (const hoop of p.hoops) {
          hoop.mesh.material.opacity = ((here ? 0.58 : 0.26) + fade * 0.18) * through;
          hoop.mesh.position.y = hoop.baseY + Math.sin(t * hoop.speed + hoop.phase + p.phase) * hoop.bob;
          hoop.mesh.scale.setScalar(1 + Math.sin(t * (hoop.speed + 0.1) + hoop.phase) * hoop.pulse);
        }
        p.cap.position.y = p.capY + Math.sin(t * 0.76 + p.phase) * 0.6;
        p.cap.material.opacity = (0.24 + fade * 0.56) * mix * through;
        p.crown.material.opacity = ((here ? 0.16 : 0.08) + fade * 0.12) * through;
        const breath = p.crownSize * (1 + Math.sin(t * 0.9 + p.phase) * 0.05);
        p.crown.scale.set(breath, breath, 1);
        p.label.material.opacity = (here ? 0.26 + fade * 0.66 : 0.1 + fade * 0.18) * through;

        const places = p.flow.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < p.motes.length; i += 1) {
          const mote = p.motes[i]!;
          const angle = mote.angle + t * mote.spin;
          places.setXYZ(i, Math.cos(angle) * mote.radius, ((mote.offset + t * mote.speed) % 1) * height, Math.sin(angle) * mote.radius);
        }
        places.needsUpdate = true;
        p.flow.material.opacity = ((here ? 0.24 : 0.1) + fade * 0.22) * through;
      }
    },
  };
}
