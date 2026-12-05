// A thin accent rim and a matching clip for the live picture. Both follow the
// billboard, so the video texture can update directly from its media element.
import * as THREE from "three";
import type { Billboard } from "./ctx.ts";
import { canvasOf, roundRect } from "./draw.ts";

let mask: THREE.CanvasTexture | null = null;
export function previewFrame(face: Billboard, colour: string) {
  if (!mask) {
    const { canvas, g } = canvasOf(256, 256);
    g.fillStyle = "#000";
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = "#fff";
    roundRect(g, 0, 0, 256, 256, 20);
    g.fill();
    mask = new THREE.CanvasTexture(canvas);
  }
  const rim = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    color: colour, alphaMap: mask, transparent: true, opacity: 0.62, depthWrite: false, depthTest: false, fog: false,
  }));
  rim.renderOrder = 9;
  rim.scale.set(1.022, 1.036, 1);
  rim.position.z = -0.015;
  rim.visible = false;
  face.add(rim);
  return {
    show(picture: boolean) {
      if (rim.visible === picture) return;
      rim.visible = picture;
      face.material.alphaMap = picture ? mask : null;
      face.material.needsUpdate = true;
    },
  };
}
