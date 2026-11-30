// The scenery: rings of city outline on the horizon that follow the view, sixteen floating towers, loops on the
// floor, a grid far below it, three rings round the most important pillar, clouds, sparks and the confetti.
// Everything but the horizon and the confetti is laid out round the middle of what is loaded. The horizon grows
// with the world, but never past what the view can see to.
import * as THREE from "three";
import type { WorldPillar } from "@egg/schema/world";
import { WORLD } from "@egg/schema/world";
import { createConfetti } from "./confetti.ts";
import { CAMERA, accent, accents, clamp } from "./config.ts";
import type { Billboard, Ctx, Events } from "./ctx.ts";
import { bandTexture, cloudTexture, tower, type Tower } from "./skyline.ts";
import { flat, type Flat } from "./standing.ts";

type Band = { mesh: Flat; texture: THREE.Texture; radius: number; lift: number; turn: number; opacity: number; drift: number; scroll: number; phase: number };
type Floating = Tower & { at: THREE.Vector3; baseY: number; bob: number; phase: number; spin: number };
type Orbit = { mesh: Flat; speed: number; tiltX: number; tiltY: number; swingX: number; swingY: number; rateX: number; rateY: number; phase: number };
type Cloud = { mesh: Billboard; baseY: number; float: number; phase: number };
type Spark = { mesh: Flat; baseY: number; bob: number; phase: number; spin: number };
type Laid = { group: THREE.Group; x: number; z: number; span: number; minor: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>; major: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>; towers: Floating[]; clouds: Cloud[]; sparks: Spark[] };

const BANDS = [
  { seed: "skyline-band-primary", reach: 5.8, least: 1200, most: 2100, height: 450, lift: 120, opacity: 0.18, repeat: 6.8, drift: 0.18, scroll: 0.0022 },
  { seed: "skyline-band-secondary", reach: 6.7, least: 1450, most: 2280, height: 1040 / 3, lift: 156, opacity: 0.11, repeat: 5.4, drift: 0.14, scroll: -0.0012 },
] as const;

const line = (points: number[], colour: string, opacity: number): THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> =>
  new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3)), new THREE.LineBasicMaterial({ color: new THREE.Color(colour), transparent: true, opacity, fog: false }));

export function init(ctx: Ctx): void {
  const confetti = createConfetti(ctx);

  // The horizon: two wide open rings seen from inside. They are made once and only grow with the world.
  const bands = BANDS.map((layer, i): Band => {
    const texture = bandTexture(ctx, layer.seed, layer.repeat);
    const mesh = flat(new THREE.CylinderGeometry(1, 1, layer.height, 96, 1, true), "#ffffff", layer.opacity, { side: THREE.BackSide, depthWrite: false });
    mesh.material.map = texture;
    mesh.scale.set(layer.least, 1, layer.least);
    mesh.rotation.y = i * 0.18;
    mesh.frustumCulled = false;
    ctx.layers.decor.add(mesh);
    return { mesh, texture, radius: layer.least, lift: layer.lift, turn: mesh.rotation.y, opacity: layer.opacity, drift: layer.drift, scroll: layer.scroll, phase: i * 1.4 };
  });

  let laid: Laid | null = null;
  let orbits: { group: THREE.Group; of: string; rings: Orbit[] } | null = null;

  /** What is laid out by the size of the world: grid, floor loops, towers, clouds, sparks. */
  function lay(x: number, z: number, span: number): Laid {
    const group = new THREE.Group();

    // A grid far under the floor. From high up it reads as a ground beneath the world.
    const gridY = -Math.max(72, span * 0.32);
    const extent = span * 2.8;
    const step = Math.max(18, Math.round(span / 12));
    const fine: number[] = [];
    const bold: number[] = [];
    for (let offset = -extent / 2; offset <= extent / 2; offset += step) {
      const at = Math.round(offset);
      const into = Math.abs(at) % (step * 4) === 0 ? bold : fine;
      into.push(x + at, gridY, z - extent / 2, x + at, gridY, z + extent / 2, x - extent / 2, gridY, z + at, x + extent / 2, gridY, z + at);
    }
    const minor = line(fine, "#b7dcff", 0.05);
    const major = line(bold, "#ff8fc8", 0.08);
    group.add(minor, major);

    for (let i = 0; i < 4; i += 1) {
      const loop = new THREE.EllipseCurve(0, 0, span * (0.34 + i * 0.15), span * (0.2 + i * 0.11), 0, Math.PI * 2, false, i * 0.36);
      const points = loop.getPoints(160).map((p) => new THREE.Vector3(x + p.x, -1.4 + i * 0.04, z + p.y));
      group.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: new THREE.Color(accent(`floor-${i}`)), transparent: true, opacity: 0.14, fog: false })));
    }

    const towers: Floating[] = [];
    for (let i = 0; i < 16; i += 1) {
      const angle = i * ((Math.PI * 2) / 16) + (i % 2) * 0.12;
      const at = new THREE.Vector3(x + Math.cos(angle) * span * (1.5 + (i % 4) * 0.08), 44 + (i % 5) * 16, z + Math.sin(angle) * span * (1.72 + (i % 3) * 0.1));
      const built = tower(ctx, `skyline-${i}`, 14 + (i % 4) * 3.5, 12 + ((i + 1) % 3) * 3.2, 92 + (i % 6) * 24);
      built.group.position.copy(at);
      built.group.rotation.y = -angle + Math.PI / 2 + ((i % 3) - 1) * 0.08;
      group.add(built.group);
      towers.push({ ...built, at, baseY: at.y, bob: 0.18 + (i % 4) * 0.04, phase: i * 0.44, spin: (i % 2 === 0 ? 1 : -1) * (0.006 + (i % 3) * 0.002) });
    }

    const clouds = [
      { x: -0.54, y: 188, z: -0.2, width: 146, height: 74 }, { x: 0.56, y: 212, z: -0.08, width: 172, height: 88 },
      { x: -0.22, y: 236, z: 0.42, width: 134, height: 68 }, { x: 0.18, y: 176, z: 0.52, width: 118, height: 60 },
    ].map((c, i): Cloud => {
      const mesh = ctx.billboard(cloudTexture(), c.width, c.height, { opacity: 0.82, order: 1 });
      mesh.position.set(x + span * c.x, c.y, z + span * c.z);
      group.add(mesh);
      return { mesh, baseY: c.y, float: 5 + i * 1.2, phase: i * 1.4 };
    });

    const sparks: Spark[] = [];
    for (let i = 0; i < 34; i += 1) {
      const mesh = flat(new THREE.OctahedronGeometry(0.34 + (i % 4) * 0.12, 0), accent(`spark-${i}`), 0.88);
      mesh.position.set(x + Math.cos(i * 0.54) * span * (0.18 + (i % 6) * 0.06), 34 + (i % 8) * 12, z + Math.sin(i * 0.54) * span * (0.16 + (i % 6) * 0.08));
      group.add(mesh);
      sparks.push({ mesh, baseY: mesh.position.y, bob: 0.52 + (i % 5) * 0.08, phase: i * 0.34, spin: 0.38 + (i % 4) * 0.1 });
    }

    ctx.layers.decor.add(group);
    return { group, x, z, span, minor, major, towers, clouds, sparks };
  }

  /** Three tilted rings turning round the pillar that matters most. */
  function ring(pillar: WorldPillar): NonNullable<typeof orbits> {
    const c = accents(pillar.id);
    const group = new THREE.Group();
    group.position.set(pillar.x, pillar.y + pillar.height * 0.58, pillar.z);
    const rings = [c.primary, c.secondary, c.tertiary].map((colour, i): Orbit => {
      const mesh = flat(new THREE.TorusGeometry(pillar.radius * (2.3 + i * 0.68), 0.72, 10, 96), colour, 0.34);
      group.add(mesh);
      return { mesh, speed: (i % 2 === 0 ? 1 : -1) * (0.06 + i * 0.03), tiltX: Math.PI / 2 + i * 0.14, tiltY: i * 0.32, swingX: 0.045 + i * 0.016, swingY: 0.03 + i * 0.012, rateX: 0.52 + i * 0.12, rateY: 0.34 + i * 0.09, phase: i * 1.2 };
    });
    ctx.layers.decor.add(group);
    return { group, of: [pillar.id, pillar.x, pillar.y, pillar.z, pillar.radius, pillar.height].join("|"), rings };
  }

  function onLand({ pillars, tags }: Events["land"]): void {
    // The extent of what is loaded, or of the whole world when nothing is.
    const b = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (const p of [...pillars, ...tags]) {
      b.minX = Math.min(b.minX, p.x); b.maxX = Math.max(b.maxX, p.x);
      b.minZ = Math.min(b.minZ, p.z); b.maxZ = Math.max(b.maxZ, p.z);
    }
    const bounds = Number.isFinite(b.minX) ? b : ctx.meta?.bounds;
    if (!bounds) return;
    const x = (bounds.minX + bounds.maxX) / 2;
    const z = (bounds.minZ + bounds.maxZ) / 2;
    const span = Math.max(180, Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) * 0.78);

    // A topic coming into range at the edge nudges the extent. The scenery only moves for a change that shows.
    const slack = (laid?.span ?? 0) * 0.06;
    if (!laid || Math.abs(laid.span - span) > slack || Math.hypot(laid.x - x, laid.z - z) > slack) {
      if (laid) ctx.drop(laid.group);
      laid = lay(x, z, span);
      for (const [i, band] of bands.entries()) {
        band.radius = clamp(span * BANDS[i]!.reach, BANDS[i]!.least, BANDS[i]!.most);
        band.mesh.scale.set(band.radius, 1, band.radius);
      }
    }

    const main = pillars.reduce<WorldPillar | null>((best, p) => (!best || p.importance > best.importance ? p : best), null);
    const of = main ? [main.id, main.x, main.y, main.z, main.radius, main.height].join("|") : "";
    if (orbits && orbits.of !== of) { ctx.drop(orbits.group); orbits = null; }
    if (main && !orbits) orbits = ring(main);
  }
  ctx.on("land", onLand);
  // Until anything is loaded the scenery stands round the middle of the whole world.
  ctx.on("meta", () => { if (!laid) onLand({ pillars: [], tags: [], things: [] }); });

  ctx.frame((dt, t) => {
    const eye = ctx.camera.position;
    confetti.frame(dt, t);

    // The horizon keeps its distance: it goes wherever the view goes, and its city slides slowly round.
    for (const band of bands) {
      const sway = Math.sin(t * band.drift + band.phase);
      band.mesh.position.set(eye.x, eye.y + band.lift + sway * 4.2, eye.z);
      band.mesh.rotation.y = band.turn + Math.sin(t * band.drift * 0.72 + band.phase) * 0.018;
      band.mesh.material.opacity = band.opacity + sway * 0.02;
      band.texture.offset.x = (((t * band.scroll) % 1) + 1) % 1;
    }

    for (const orbit of orbits?.rings ?? []) {
      orbit.mesh.rotation.x = orbit.tiltX + Math.sin(t * orbit.rateX + orbit.phase) * orbit.swingX;
      orbit.mesh.rotation.y = orbit.tiltY + Math.cos(t * orbit.rateY + orbit.phase * 0.7) * orbit.swingY;
      orbit.mesh.rotation.z += dt * orbit.speed;
    }
    if (!laid) return;

    // The grid below shows more the higher the person flies.
    const high = clamp((eye.y - CAMERA.minY) / Math.max(1, CAMERA.maxY - CAMERA.minY), 0, 1);
    laid.minor.material.opacity = 0.04 + high * 0.07;
    laid.major.material.opacity = 0.075 + high * 0.11;

    const near = WORLD.fogNear * 1.6;
    for (const tw of laid.towers) {
      const fade = 1 - clamp((tw.at.distanceTo(eye) - near) / Math.max(1, WORLD.fogFar * 1.18 - near), 0, 1);
      tw.group.position.y = tw.baseY + Math.sin(t * tw.bob + tw.phase) * 2.8;
      tw.group.rotation.y += dt * tw.spin;
      for (const body of tw.bodies) body.material.opacity = 0.04 + fade * 0.18;
      for (const outline of tw.outlines) outline.material.opacity = 0.08 + fade * 0.26;
      for (const hoop of tw.hoops) {
        hoop.material.opacity = 0.06 + fade * 0.16;
        hoop.rotation.z += dt * 0.08;
      }
      tw.halo.material.opacity = 0.03 + fade * 0.1;
    }
    for (const cloud of laid.clouds) cloud.mesh.position.y = cloud.baseY + Math.sin(t * 0.32 + cloud.phase) * cloud.float;
    for (const spark of laid.sparks) {
      spark.mesh.position.y = spark.baseY + Math.sin(t * spark.bob + spark.phase) * 4.6;
      spark.mesh.rotation.x += dt * spark.spin;
      spark.mesh.rotation.y += dt * spark.spin * 1.2;
    }
  });
}
