// A few suspended strings across the whole skyline. Only nearby lanterns need their
// metalwork, a pool on the ground and a physical light. Further away the glow is a sprite.
import * as THREE from "three";
import type { WorldPillar } from "@egg/schema/world";
import type { Ctx } from "./ctx.ts";
import { hash } from "./config.ts";
import { lanternModel } from "./lantern-model.ts";
import { near } from "./near-light.ts";
import { shared } from "./stuff.ts";

type Stop = { x: number; y: number; z: number };
type LanternString = { from: Stop; to: Stop; count: number; size: number; colour: string };
export type RoomSize = { width: number; length: number; height: number };
const TINT = ["#b4f6f3", "#d7ccff", "#c5dbff"] as const;

function cityStrings(pillars: WorldPillar[]): LanternString[] {
  const hubs = pillars.length ? [...pillars] : [{ id: "arrival", x: 0, y: 0, z: 0, radius: 20 }];
  hubs.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z) || a.id.localeCompare(b.id));
  const strings: LanternString[] = [];
  for (const hub of hubs) {
    if (strings.some(s => Math.hypot(s.from.x - hub.x, s.from.z - hub.z) < 190)) continue;
    const angle = hash(hub.id) % 360 * Math.PI / 180;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const at = (d: number, h: number) => ({ x: hub.x + dx * d, z: hub.z + dz * d, y: hub.y + h });
    strings.push({ from: at(hub.radius + 8, 25), to: at(hub.radius + 133, 29), count: 4, size: 2, colour: TINT[strings.length]! });
    if (strings.length === TINT.length) break;
  }
  return strings;
}

function roomStrings(room: RoomSize): LanternString[] {
  const size = Math.min(room.width, room.length, room.height) * 0.026;
  return (room.width < 90 ? [-1] : [-1, 1]).map((side, i) => {
    const x = side * room.width * 0.35, z = room.length * 0.38;
    return { from: { x, y: room.height * 0.57, z: -z }, to: { x, y: room.height * 0.57, z }, count: 3, size, colour: TINT[i]! };
  });
}

export function routeLanterns(ctx: Ctx) {
  const group = new THREE.Group();
  group.name = "Lantern routes";
  ctx.scene.add(group);
  const model = lanternModel();
  const poolGeometry = shared(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const wire = shared(new THREE.LineBasicMaterial({ color: "#727388", transparent: true, opacity: 0.65 }));
  const lights = Array.from({ length: 3 }, () => near(new THREE.PointLight(0xffffff, 0, 40)));
  ctx.scene.add(...lights);
  type Lamp = { at: THREE.Vector3; size: number; colour: string; detail: THREE.Group; pool: THREE.Mesh; glow: THREE.Sprite; distance: number };
  let lamps: Lamp[] = [];
  let pillars: WorldPillar[] = [], layout = "", dirty = true;
  let room: RoomSize | undefined;
  function draw() {
    for (const child of [...group.children]) ctx.drop(child);
    // These sprites and pools share a texture across all rebuilds.
    for (const lamp of lamps) { lamp.glow.material.dispose(); (lamp.pool.material as THREE.Material).dispose(); }
    lamps = [];
    for (const { from, to, count, size, colour } of room ? roomStrings(room) : cityStrings(pillars)) {
      const point = (t: number) => new THREE.Vector3(
        from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * size * 2.5, from.z + (to.z - from.z) * t);
      const cable = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 21 }, (_, i) => point(i / 20))), wire);
      group.add(cable);
      for (let i = 0; i < count; i++) {
        const at = point((i + 0.5) / count);
        at.y -= size * 1.78;
        const detail = new THREE.Group();
        detail.name = "Hanging lantern";
        detail.position.copy(at);
        detail.scale.setScalar(size);
        detail.add(new THREE.Mesh(model.cage, model.bronze), new THREE.Mesh(model.glass, model.frosted));
        const glow = new THREE.Sprite(shared(new THREE.SpriteMaterial({ map: model.halo, color: colour, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
        shared(glow.geometry);
        glow.name = "Lantern glow";
        glow.position.copy(at);
        glow.scale.setScalar(size * 6);
        const pool = new THREE.Mesh(poolGeometry, shared(new THREE.MeshBasicMaterial({ map: model.halo, color: colour, transparent: true, opacity: 0.13, depthWrite: false, blending: THREE.AdditiveBlending })));
        pool.position.set(at.x, 0.08, at.z);
        pool.scale.setScalar(size * 14);
        pool.renderOrder = -7;
        group.add(detail, pool, glow);
        lamps.push({ at, size, colour, detail, pool, glow, distance: Infinity });
      }
    }
    dirty = false;
  }
  ctx.on("land", ({ pillars: next }) => {
    const key = next.map(p => [p.id, p.x, p.y, p.z, p.radius].join("/")).join("|");
    if (key !== layout) { layout = key; pillars = next; dirty = true; }
  });
  return {
    show(dark: boolean, next?: RoomSize) {
      if (next?.width !== room?.width || next?.length !== room?.length || next?.height !== room?.height) dirty = true;
      room = next;
      group.visible = dark && (!ctx.own || !!room);
      for (const light of lights) light.visible = group.visible;
    },
    frame() {
      if (!group.visible) return;
      if (dirty) draw();
      for (const lamp of lamps) {
        const cameraDistance = lamp.at.distanceTo(ctx.camera.position);
        lamp.distance = Math.min(cameraDistance, lamp.at.distanceTo(ctx.me.pos));
        const d = cameraDistance / lamp.size;
        lamp.detail.visible = d < (lamp.detail.visible ? 104 : 96);
        lamp.pool.visible = d < 96;
        const far = 1 - THREE.MathUtils.smoothstep(d, 80, 230);
        lamp.glow.visible = far > 0;
        lamp.glow.material.opacity = 0.35 * far;
      }
      lamps.sort((a, b) => a.distance - b.distance);
      lights.forEach((light, i) => {
        const lamp = lamps[i];
        if (!lamp) { light.intensity = 0; return; }
        light.position.copy(lamp.at);
        light.position.y -= lamp.size * 1.55;
        light.color.set(lamp.colour);
        light.distance = lamp.size * 23;
        light.intensity = lamp.size ** 2 * 165 * (1 - THREE.MathUtils.smoothstep(lamp.distance / lamp.size, 58, 95));
      });
    },
  };
}
