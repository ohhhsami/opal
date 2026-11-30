// 2,200 pieces of paper confetti that hang in the air: they bob, sway and drift sideways, and never fall. One
// draw for all of them. The box they fill goes with the view, so there is confetti wherever the person flies.
import * as THREE from "three";
import { CAMERA, accent } from "./config.ts";
import type { Ctx } from "./ctx.ts";
import { canvasOf, textureOf } from "./draw.ts";

const COUNT = 2200;
const BOX = { halfX: 360, halfZ: 420, minY: -36, maxY: Math.max(CAMERA.maxY + 72, 340) } as const;

type Piece = { x: number; z: number; baseY: number; driftX: number; driftZ: number; bob: number; bobSpeed: number; sway: number; phase: number };

/** A place kept within `half` of a middle by coming round the other side. */
const wrapped = (v: number, middle: number, half: number): number => middle - half + ((((v - middle + half) % (half * 2)) + half * 2) % (half * 2));

/** One piece: a slightly crooked slip of paper on its corner, with a fold across it. White, to be tinted. */
function pieceTexture(size = 92): THREE.CanvasTexture {
  const { canvas, g } = canvasOf(size, size);
  const w = size * 0.23;
  const h = size * 0.42;
  g.translate(size / 2, size / 2);
  g.rotate(Math.PI / 4);
  g.beginPath();
  g.moveTo(-w, -h * 0.78);
  g.lineTo(w, -h);
  g.lineTo(w * 1.06, h * 0.82);
  g.lineTo(-w * 0.94, h);
  g.closePath();
  g.fillStyle = "rgba(255, 255, 255, 0.98)";
  g.fill();
  g.lineWidth = size * 0.028;
  g.strokeStyle = "rgba(255, 255, 255, 0.42)";
  g.stroke();
  g.beginPath();
  g.moveTo(-w * 0.7, -h * 0.16);
  g.lineTo(w * 0.74, h * 0.1);
  g.strokeStyle = "rgba(255, 255, 255, 0.28)";
  g.lineWidth = size * 0.02;
  g.stroke();
  return textureOf(canvas);
}

export function createConfetti(ctx: Ctx): { frame(dt: number, t: number): void } {
  const places = new Float32Array(COUNT * 3);
  const colours = new Float32Array(COUNT * 3);
  const white = new THREE.Color("#ffffff");
  const from = ctx.me.pos;
  const pieces = Array.from({ length: COUNT }, (_, i): Piece => {
    new THREE.Color(accent(`confetti-${i}`)).lerp(white, 0.03 + Math.random() * 0.08).toArray(colours, i * 3);
    const y = BOX.minY + Math.random() * (BOX.maxY - BOX.minY);
    return {
      x: from.x + (Math.random() - 0.5) * BOX.halfX * 2, z: from.z + (Math.random() - 0.5) * BOX.halfZ * 2, baseY: y,
      driftX: (Math.random() - 0.5) * 4.2, driftZ: (Math.random() - 0.5) * 4.8,
      bob: 0.28 + Math.random() * 1.1, bobSpeed: 0.22 + Math.random() * 0.52, sway: 0.6 + Math.random() * 1.2, phase: Math.random() * Math.PI * 2,
    };
  });
  const at = new THREE.BufferAttribute(places, 3);
  at.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry().setAttribute("position", at).setAttribute("color", new THREE.BufferAttribute(colours, 3));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({ map: pieceTexture(), size: 1.7, transparent: true, opacity: 0.98, depthWrite: false, sizeAttenuation: true, alphaTest: 0.12, fog: false, vertexColors: true }));
  points.renderOrder = 2;
  // The pieces move every frame and the box moves with the view: there is no fixed outline to cull by.
  points.frustumCulled = false;
  ctx.layers.decor.add(points);

  return {
    frame(dt, t) {
      const eye = ctx.camera.position;
      // The flutter was tuned at sixty frames a second: keep it the same at any other rate.
      const beat = dt * 60;
      for (let i = 0; i < COUNT; i += 1) {
        const p = pieces[i]!;
        p.x += p.driftX * dt + Math.sin(t * p.sway + p.phase) * 0.12 * beat;
        p.z += p.driftZ * dt + Math.cos(t * p.sway * 0.82 + p.phase) * 0.1 * beat;
        // A piece that leaves one side of the box comes in at the other.
        p.x = wrapped(p.x, eye.x, BOX.halfX);
        p.z = wrapped(p.z, eye.z, BOX.halfZ);
        places[i * 3] = p.x;
        places[i * 3 + 1] = p.baseY + Math.sin(t * p.bobSpeed + p.phase) * p.bob + Math.cos(t * p.bobSpeed * 0.62 + p.phase * 0.5) * p.bob * 0.28;
        places[i * 3 + 2] = p.z;
      }
      at.needsUpdate = true;
    },
  };
}
