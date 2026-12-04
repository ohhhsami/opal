import { length, mix, normalView, smoothstep, uniform, uv, vec3 } from "three/tsl";
import { CapsuleGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicNodeMaterial, MeshStandardMaterial, PlaneGeometry, PointLight, Sprite, SpriteNodeMaterial } from "three/webgpu";
import type { Material } from "three/webgpu";
import { areasFor, penFloor } from "../life/areas.ts";
import { LAMP_COLOURS, LAMP_RANGE } from "./lamp-light.ts";

/** Small lanterns beside the play floor and the sleeping area. Positions are in room coordinates. */
export function makeNightLamps(reach: number) {
  const areas = areasFor(reach);
  const floor = penFloor(areas);
  const side = floor.w / 2 + 0.15;
  const places = [[-side, 0.47, 1.38], [side, 0.57, 0.50], [areas.nest.x, 0.73, -2.10]] as const;
  const group = new Group();
  group.name = "Studio night lamps";
  const base = new CylinderGeometry(0.103, 0.13, 0.054, 32);
  const stem = new CylinderGeometry(0.027, 0.045, 1, 20);
  const lens = new CapsuleGeometry(0.048, 0.18, 6, 24);
  const cap = new CylinderGeometry(0.053, 0.056, 0.033, 24);
  const plane = new PlaneGeometry(1, 1);
  const metal = new MeshStandardMaterial({ color: "#555162", metalness: 0.48, roughness: 0.35 });
  const materials: Material[] = [metal];
  const distance = length(uv().sub(0.5)).mul(2);
  const falloff = smoothstep(0, 1, distance).oneMinus();

  const lights = places.map(([x, y, z], i) => {
    const colour = new Color(LAMP_COLOURS[i]);
    const light = new PointLight(colour, 2.8, LAMP_RANGE, 2);
    light.position.set(x, y, z);
    group.add(light);

    const foot = new Mesh(base, metal);
    foot.position.set(x, 0.027, z);
    const post = new Mesh(stem, metal);
    post.scale.y = y - 0.12;
    post.position.set(x, post.scale.y / 2, z);
    const glass = new MeshBasicNodeMaterial();
    glass.colorNode = mix(uniform(colour), vec3(1), normalView.z.abs().pow(2).mul(0.9));
    const bulb = new Mesh(lens, glass);
    bulb.position.copy(light.position);
    const lid = new Mesh(cap, metal);
    lid.position.set(x, y + 0.134, z);

    const haze = new SpriteNodeMaterial({ color: colour, transparent: true, depthWrite: false });
    haze.opacityNode = falloff.pow(2.6).mul(0.46);
    const halo = new Sprite(haze);
    halo.position.copy(light.position);
    halo.scale.set(0.66, 0.84, 1);

    // The studio floor catches shadows and the carpet is unlit. Give both the same soft pool.
    const spill = new MeshBasicNodeMaterial({ color: colour, transparent: true, depthWrite: false });
    spill.opacityNode = falloff.pow(2.2).mul(0.23);
    const pool = new Mesh(plane, spill);
    pool.position.set(x, 0.002, z);
    pool.rotation.x = -Math.PI / 2;
    pool.scale.setScalar(LAMP_RANGE * 1.85);
    pool.renderOrder = -10.5;
    group.add(foot, post, bulb, lid, halo, pool);
    materials.push(glass, haze, spill);
    return light;
  });
  return { group, lights, dispose() {
    for (const geometry of [base, stem, lens, cap, plane]) geometry.dispose();
    for (const material of materials) material.dispose();
    for (const light of lights) light.dispose();
  } };
}
