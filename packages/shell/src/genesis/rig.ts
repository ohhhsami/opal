// Where the view is at each moment of setup (plan/48-onboarding.md). One path, written by hand: far among
// loose stars, above the galaxy, close to the pearl, closer to Opal, then round behind Opal and looking back up
// at the giant. The scene's one number, 0 to 4, says how far along it the view is.
import type { PerspectiveCamera } from "three/webgpu";

type Key = { az: number; el: number; d: number; fov: number; look: readonly [number, number, number] };

const KEYS: Key[] = [
  { az: 8, el: 30, d: 25, fov: 42, look: [0, 0, 0] },
  { az: 13, el: 36, d: 21, fov: 42, look: [0, 0, 0] },
  { az: 28, el: 14, d: 6.4, fov: 40, look: [0, 0, 0] },
  { az: 46, el: 6, d: 4.6, fov: 40, look: [0, 0, 0] },
  { az: 200, el: 5, d: 10.6, fov: 56, look: [2.1, 3.1, 9] },
];

const ease = (x: number): number => x * x * x * (x * (x * 6 - 15) + 10);
const RAD = Math.PI / 180;

/** Puts the camera where the path is at `s`. `nudge` is the pointer, -1 to 1 each way: a degree or two, no more. */
export function place(camera: PerspectiveCamera, s: number, nudge: readonly [number, number]): void {
  const at = Math.min(KEYS.length - 1.0001, Math.max(0, s));
  const i = Math.floor(at);
  const a = KEYS[i]!, b = KEYS[i + 1]!;
  const k = ease(at - i);
  const mix = (x: number, y: number): number => x + (y - x) * k;
  const az = (mix(a.az, b.az) + nudge[0] * 1.7) * RAD;
  const el = (mix(a.el, b.el) - nudge[1] * 1.2) * RAD;
  const d = mix(a.d, b.d);
  // Round the back of Opal the path swings wide, so the hand is passed and not gone through.
  const wide = i === 3 ? Math.sin(k * Math.PI) * 2.2 : 0;
  camera.position.set(Math.sin(az) * Math.cos(el) * (d + wide), Math.sin(el) * (d + wide), Math.cos(az) * Math.cos(el) * (d + wide));
  camera.lookAt(mix(a.look[0], b.look[0]), mix(a.look[1], b.look[1]), mix(a.look[2], b.look[2]));
  const fov = mix(a.fov, b.fov);
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
