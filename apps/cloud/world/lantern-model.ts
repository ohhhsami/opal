// One hanging lantern, shared by all the strings. The frosted glass is luminous between
// four bronze uprights; the canopy, foot and hanging ring stay dark against it.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { canvasOf, textureOf } from "./draw.ts";
import { shared } from "./stuff.ts";

function turned(profile: number[][], sides: number) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides);
}

function frameGeometry() {
  const frame: THREE.BufferGeometry[] = [
    turned([[0.01, 1.48], [0.22, 1.38], [0.52, 1.08], [0.88, 0.92], [1.09, 0.84], [1.09, 0.75], [0.56, 0.72]], 8),
    turned([[0.02, -1.31], [0.18, -1.13], [0.49, -0.94], [0.72, -0.85], [0.72, -0.72]], 8),
    new THREE.TorusGeometry(0.18, 0.052, 5, 12).translate(0, 1.62, 0),
  ];
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2;
    const curve = new THREE.LineCurve3(new THREE.Vector3(Math.cos(a) * 0.63, -0.83, Math.sin(a) * 0.63), new THREE.Vector3(Math.cos(a) * 0.88, 0.8, Math.sin(a) * 0.88));
    frame.push(new THREE.TubeGeometry(curve, 1, 0.06, 5, false));
  }
  const merged = mergeGeometries(frame)!;
  for (const g of frame) g.dispose();
  // Bake the reflections into the small frame. The light inside the glass would otherwise
  // overexpose the metal cap when a viewer flies right up to the lantern.
  const normals = merged.getAttribute("normal");
  const colours = new Float32Array(normals.count * 3);
  const shadow = new THREE.Color("#322d40"), rim = new THREE.Color("#ad9682"), tint = new THREE.Color();
  for (let i = 0; i < normals.count; i++) {
    const lit = normals.getX(i) * -0.45 + normals.getY(i) * 0.72 + normals.getZ(i) * 0.48;
    tint.lerpColors(shadow, rim, THREE.MathUtils.clamp(0.26 + lit * 0.7, 0, 1)).toArray(colours, i * 3);
  }
  merged.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  return shared(merged);
}

export function lanternModel() {
  const { canvas, g } = canvasOf(128, 128);
  const glass = g.createLinearGradient(0, 0, 0, 128);
  glass.addColorStop(0, "#5d829e");
  glass.addColorStop(0.23, "#c4e7eb");
  glass.addColorStop(0.60, "#eff4e8");
  glass.addColorStop(1, "#8cb9cb");
  g.fillStyle = glass;
  g.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 16) {
    const bevel = g.createLinearGradient(x, 0, x + 16, 0);
    bevel.addColorStop(0, "#172d5144");
    bevel.addColorStop(0.3, "#ffffff22");
    bevel.addColorStop(1, "#ffffff00");
    g.fillStyle = bevel;
    g.fillRect(x, 0, 16, 128);
  }
  const halo = canvasOf(96, 96);
  const fall = halo.g.createRadialGradient(48, 48, 0, 48, 48, 47);
  for (const [at, alpha] of [[0, 1], [0.18, 0.73], [0.37, 0.28], [0.60, 0.075], [0.8, 0.016], [1, 0]] as const)
    fall.addColorStop(at, `rgba(255,255,255,${alpha})`);
  halo.g.fillStyle = fall;
  halo.g.fillRect(0, 0, 96, 96);
  return {
    halo: textureOf(halo.canvas),
    cage: frameGeometry(),
    bronze: shared(new THREE.MeshBasicMaterial({ vertexColors: true })),
    glass: shared(turned([[0.54, -0.82], [0.66, -0.62], [0.88, 0.72], [0.78, 0.81]], 8)),
    frosted: shared(new THREE.MeshBasicMaterial({ map: textureOf(canvas), toneMapped: false })),
  };
}
