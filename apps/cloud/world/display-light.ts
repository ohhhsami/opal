// Soft spill outside the bezel. Three dim practical lights follow the selected display,
// or the nearest visible one when browsing. The picture itself remains unlit.
// The three lights are always in the scene, dark when no display is near: every lit shader is written for the set
// of lights there is, so one that came and went would have them all written again, which stops the page.
import * as THREE from "three";
import { canvasOf, textureOf } from "./draw.ts";
import { near } from "./near-light.ts";
import { shared } from "./stuff.ts";
import { showing } from "./standing.ts";

const EDGES = [
  { x: -0.50, y: 0.17, colour: "#77cae5" },
  { x: 0.50, y: 0.22, colour: "#b29ee0" },
  { x: 0.12, y: -0.50, colour: "#82a8df" },
] as const;
const PAD = 1.45;

function bezel() {
  const { g, canvas } = canvasOf(320, 320);
  for (const { x, y, colour } of EDGES) {
    g.save();
    g.translate(160 + x * 320 / PAD, 160 - y * 320 / PAD);
    g.scale(y === -0.5 ? 2.4 : 0.72, y === -0.5 ? 0.72 : 2.4);
    const fall = g.createRadialGradient(0, 0, 0, 0, 0, 46);
    fall.addColorStop(0, colour);
    fall.addColorStop(0.22, colour + "9c");
    fall.addColorStop(1, colour + "00");
    g.fillStyle = fall;
    g.fillRect(-46, -46, 92, 92);
    g.restore();
  }
  return shared(new THREE.MeshBasicMaterial({ map: textureOf(canvas), transparent: true, opacity: 0.32, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
}

export function displayLights(scene: THREE.Scene) {
  const lights = EDGES.map(edge => near(new THREE.PointLight(edge.colour, 0, 12)));
  for (const light of lights) light.name = "Display spill";
  scene.add(...lights);
  const geometry = shared(new THREE.PlaneGeometry(1, 1));
  const material = bezel();
  const displays = new Map<THREE.Mesh, () => boolean>();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();
  return {
    attach(face: THREE.Object3D, width = 1, height = 1, priority = () => false) {
      const glow = new THREE.Mesh(geometry, material);
      glow.name = "Display edge glow";
      glow.scale.set(width * PAD, height * PAD, 1);
      glow.position.z = -0.06;
      glow.renderOrder = 8;
      face.add(glow);
      displays.set(glow, priority);
      return { glow, remove() { displays.delete(glow); face.remove(glow); } };
    },
    frame(eye: THREE.Vector3) {
      let best = 100 ** 2;
      let chosen: THREE.Mesh | undefined;
      for (const [glow, priority] of displays) {
        if (!showing(glow)) continue;
        const distance = glow.getWorldPosition(pos).distanceToSquared(eye);
        if (priority()) { chosen = glow; break; }
        if (distance < best) { best = distance; chosen = glow; }
      }
      if (chosen) chosen.getWorldScale(scale);
      lights.forEach((light, i) => {
        if (!chosen) { light.intensity = 0; return; }
        const edge = EDGES[i]!;
        light.position.set(edge.x / PAD, edge.y / PAD, 0.38).applyMatrix4(chosen.matrixWorld);
        const width = THREE.MathUtils.clamp(scale.x / PAD, 2, 24);
        light.distance = width * 1.1;
        light.intensity = width ** 2 * 0.085;
      });
    },
  };
}
