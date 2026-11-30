// The box a world of someone's own is (plan/36-own-worlds.md): a floor with the block grid in pale lines, the
// edges of its walls and ceiling, a sky, and how light it is. Blank is the white of the world everyone shares;
// day, sunset and night are soft bands of colour on the inside of a large ball.
import * as THREE from "three";
import { BLOCK, type OwnScene, type OwnWorld } from "@egg/schema/own-world";
import { WORLD } from "@egg/schema/world";
import type { Ctx } from "../ctx.ts";
import { canvasOf, textureOf } from "../draw.ts";
import { boxOf } from "./model.ts";
import { discard } from "./things.ts";

type Sky = { background: string; fog: string; ground: string; line: string; grid: string; gridMain: string; above: string; below: string; sun: string; sunPower: number; sunAt: [number, number, number]; bands: [number, string][]; stars: number; fogNear: number; fogFar: number };
const SKIES: Record<OwnScene["settings"]["sky"], Sky> = {
  blank: { background: "#fbfcff", fog: "#f4fbff", ground: "#ffffff", line: "#c9dcff", grid: "#bfd6ff", gridMain: "#7fa7ff", above: "#ffffff", below: "#ffe8f8", sun: "#fffaf0", sunPower: 1.16, sunAt: [120, 280, 80], bands: [], stars: 0, fogNear: WORLD.fogNear, fogFar: WORLD.fogFar },
  day: { background: "#dff3ff", fog: "#e7f7ff", ground: "#f7fbff", line: "#9cc6ff", grid: "#d0e2ff", gridMain: "#6e9fff", above: "#f7fbff", below: "#d5ebff", sun: "#fff2c4", sunPower: 1.1, sunAt: [140, 260, 40], bands: [[0, "#6db5ff"], [0.5, "#ccecff"], [1, "#fefefe"]], stars: 0, fogNear: WORLD.fogNear, fogFar: WORLD.fogFar },
  sunset: { background: "#ffe5d6", fog: "#ffe8dc", ground: "#fff8f2", line: "#ffb28f", grid: "#ffd7ca", gridMain: "#ff8f70", above: "#fff0df", below: "#ffd3c2", sun: "#ffd17a", sunPower: 0.94, sunAt: [180, 120, -110], bands: [[0, "#6c5aa8"], [0.34, "#ff8a6d"], [0.72, "#ffd2a6"], [1, "#fff5ea"]], stars: 0, fogNear: WORLD.fogNear, fogFar: WORLD.fogFar },
  night: { background: "#08111f", fog: "#0f1b31", ground: "#13243f", line: "#4e77b8", grid: "#37558f", gridMain: "#88aafc", above: "#b7d4ff", below: "#122541", sun: "#d6e6ff", sunPower: 0.52, sunAt: [-80, 180, 130], bands: [[0, "#06101d"], [0.58, "#132344"], [1, "#28456d"]], stars: 28, fogNear: 120, fogFar: 1120 },
};
// Brighter than the shared world: there the bodies are white and unlit, here floors and walls are lit and must not go grey.
const LIGHT = { even: { above: 2.5, sun: 1.5 }, dim: { above: 1.1, sun: 1 } } as const;

function skyBall(sky: Sky): THREE.Mesh {
  const { canvas, g } = canvasOf(32, 512);
  const fall = g.createLinearGradient(0, 0, 0, 512);
  for (const [stop, colour] of sky.bands) fall.addColorStop(stop, colour);
  g.fillStyle = fall;
  g.fillRect(0, 0, 32, 512);
  for (let i = 0; i < sky.stars; i += 1) {
    g.fillStyle = `rgba(255,255,255,${0.35 + ((17 * i) % 7) / 10})`;
    g.beginPath();
    g.arc((((67 * i) % 97) / 97) * 32, (((43 * i) % 71) / 71) * 512 * 0.62, 0.6 + ((29 * i) % 5) * 0.16, 0, Math.PI * 2);
    g.fill();
  }
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 18), new THREE.MeshBasicMaterial({ map: textureOf(canvas), side: THREE.BackSide, depthWrite: false, fog: false }));
  ball.renderOrder = -10;
  return ball;
}

const lines = (points: number[], colour: string, opacity: number): THREE.LineSegments => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false, fog: false }));
};

export function createBox(ctx: Ctx) {
  const group = new THREE.Group();
  ctx.layers.decor.add(group);
  // The stage's own two lights and its ground are the ones this world tints.
  const above = ctx.scene.children.find((c): c is THREE.HemisphereLight => (c as THREE.HemisphereLight).isHemisphereLight === true);
  const sun = ctx.scene.children.find((c): c is THREE.DirectionalLight => (c as THREE.DirectionalLight).isDirectionalLight === true);
  const ground = ctx.scene.children.find((c): c is THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial> => (c as THREE.Mesh).isMesh === true && (c as THREE.Mesh).geometry.type === "CircleGeometry");
  let drawn = "";

  return {
    draw(world: OwnWorld, settings: OwnScene["settings"], build: boolean): void {
      const key = `${world.width}:${world.length}:${world.height}:${world.kind}:${settings.sky}:${settings.light}:${build}`;
      if (key === drawn) return;
      drawn = key;
      for (const child of [...group.children]) discard(child);
      const sky = SKIES[settings.sky] ?? SKIES.blank, light = LIGHT[settings.light] ?? LIGHT.even;
      const box = boxOf(world);
      const w = box.maxX - box.minX, l = box.maxZ - box.minZ, h = box.maxY;

      (ctx.scene.background as THREE.Color).set(sky.background);
      const fog = ctx.scene.fog as THREE.Fog;
      fog.color.set(sky.fog);
      fog.near = sky.fogNear;
      fog.far = sky.fogFar;
      if (above) { above.color.set(sky.above); above.groundColor.set(sky.below); above.intensity = light.above; }
      if (sun) { sun.color.set(sky.sun); sun.intensity = Math.round(sky.sunPower * light.sun * 1e4) / 1e4; sun.position.set(...sky.sunAt); }
      ground?.material.color.set(sky.ground);
      if (sky.bands.length > 0) group.add(skyBall(sky));

      // The floor sits a hair under 0, so a floor of blocks whose top is 0 lies over it without flickering.
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshBasicMaterial({ color: sky.ground, fog: false }));
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.06;
      group.add(floor);

      const grid: number[] = [], main: number[] = [];
      for (let x = box.minX; x <= box.maxX + 0.001; x += BLOCK) (Math.abs(x) < 0.001 ? main : grid).push(x, 0, box.minZ, x, 0, box.maxZ);
      for (let z = box.minZ; z <= box.maxZ + 0.001; z += BLOCK) (Math.abs(z) < 0.001 ? main : grid).push(box.minX, 0, z, box.maxX, 0, z);
      const pale = lines(grid, sky.grid, build ? 0.5 : 0.22), strong = lines(main, sky.gridMain, build ? 0.5 : 0.22);
      pale.position.y = strong.position.y = 0.04;
      group.add(pale, strong);

      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, l)), new THREE.LineBasicMaterial({ color: sky.line, transparent: true, opacity: build ? 0.5 : world.kind === "field" ? 0.2 : 0.32, depthWrite: false, fog: false }));
      edges.position.y = h / 2;
      group.add(edges);

      // A room has walls: faint, and seen only from inside, so the view can stand back through one.
      if (world.kind === "room") {
        const wall = (width: number, x: number, z: number, turn: number): void => {
          const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, h), new THREE.MeshBasicMaterial({ color: sky.ground, transparent: true, opacity: 0.2, depthWrite: false, fog: false }));
          plane.position.set(x, h / 2, z);
          plane.rotation.y = turn;
          group.add(plane);
        };
        wall(w, 0, box.minZ, 0);
        wall(w, 0, box.maxZ, Math.PI);
        wall(l, box.minX, 0, Math.PI / 2);
        wall(l, box.maxX, 0, -Math.PI / 2);
      }
    },
  };
}
