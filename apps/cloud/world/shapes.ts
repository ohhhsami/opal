// The world's own shapes, in the room's manner: generous, rounded, with no hard edge for the light to catch.
import * as THREE from "three";

function squircle(rx: number, rz: number, power: number): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i <= 120; i += 1) {
    const a = (i / 120) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const k = (Math.abs(c) ** power + Math.abs(s) ** power) ** (-1 / power);
    if (i === 0) shape.moveTo(c * k * rx, s * k * rz);
    else shape.lineTo(c * k * rx, s * k * rz);
  }
  return shape;
}

/** A flat sheet lying on the ground, the outline of a slab's top: what is laid over a mat to catch shadows. */
export function sheet(rx: number, rz: number, power = 3.4): THREE.BufferGeometry {
  return new THREE.ShapeGeometry(squircle(rx, rz, power), 4).rotateX(-Math.PI / 2);
}

/** A flat soft slab lying on the ground: a squircle `rx` by `rz`, `thick` high, its top edge rolled over. */
export function slab(rx: number, rz: number, thick: number, power = 3.4): THREE.BufferGeometry {
  const shape = squircle(rx, rz, power);
  return new THREE.ExtrudeGeometry(shape, { depth: thick * 0.4, bevelEnabled: true, bevelSize: thick * 0.6, bevelThickness: thick * 0.3, bevelSegments: 4, curveSegments: 4 }).rotateX(-Math.PI / 2);
}

/** A tower standing on y = 0: straight sides, a foot that rolls under and a top that rolls over into a low dome. */
export function tower(radius: number, height: number): THREE.BufferGeometry {
  const round = Math.min(radius * 0.72, height * 0.3);
  const foot = Math.min(radius * 0.18, height * 0.1);
  const points: THREE.Vector2[] = [new THREE.Vector2(0.0001, 0)];
  for (let i = 0; i <= 8; i += 1) {
    const a = (i / 8) * (Math.PI / 2);
    points.push(new THREE.Vector2(radius - foot + Math.sin(a) * foot, foot - Math.cos(a) * foot));
  }
  for (let i = 0; i <= 22; i += 1) {
    const a = (i / 22) * (Math.PI / 2);
    // A superellipse shoulder: it leaves the side gently and flattens toward the middle of the top.
    const c = Math.cos(a) ** 0.62, s = Math.sin(a) ** 0.62;
    points.push(new THREE.Vector2(Math.max(0.0001, radius - round + c * round), height - round * 0.62 + s * round * 0.62));
  }
  points.push(new THREE.Vector2(0.0001, height));
  return new THREE.LatheGeometry(points, 64);
}

/** A soft cord through points: a round tube that follows a smooth curve. */
export function cord(points: THREE.Vector3[], radius: number, steps = 40): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), steps, radius, 10, false);
}

/** A flat ring lying on the ground, for marks on it. */
export function groundRing(inner: number, outer: number): THREE.BufferGeometry {
  return new THREE.RingGeometry(inner, outer, 72).rotateX(-Math.PI / 2);
}
