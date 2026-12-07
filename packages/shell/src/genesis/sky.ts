// The dark the stars are in (plan/48-onboarding.md): deep night in Opal's colours with slow clouds of them, never
// black and never grey. A shader on the inside of a great sphere that goes where the view goes.
import { mix, mx_fractal_noise_float, normalize, positionLocal, pow, smoothstep, uniform, vec3 } from "three/tsl";
import { BackSide, Color, Mesh, MeshBasicNodeMaterial, SphereGeometry } from "three/webgpu";

export function buildSky(palette: readonly string[]) {
  const u = { t: uniform(0), lift: uniform(0), a: uniform(new Color(palette[1] ?? "#8a5cf6")), b: uniform(new Color(palette[3] ?? "#f65cb8")) };
  const dir = normalize(positionLocal);
  const drift = u.t.mul(0.004);
  const wide = mx_fractal_noise_float(dir.mul(1.25).add(vec3(drift, 3.1, 0)), 4, 2, 0.5).mul(0.5).add(0.5);
  const fine = mx_fractal_noise_float(dir.mul(2.9).add(vec3(7.3, drift, 1.7)), 4, 2.1, 0.55).mul(0.5).add(0.5);
  // The night itself is Opal's second colour, deep down, so the whole sky turns with the colour picked.
  const base = mix(u.a.mul(0.035).add(vec3(0.002, 0.002, 0.012)), u.a.mul(0.13), smoothstep(0.2, 0.85, wide));
  const cloud = pow(smoothstep(0.42, 0.95, wide.mul(0.55).add(fine.mul(0.45))), 2);
  const tint = mix(u.a, u.b, smoothstep(0.35, 0.75, fine));
  const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, depthTest: false });
  material.colorNode = base.add(tint.mul(cloud).mul(u.lift.mul(0.1).add(0.13)));
  material.fog = false;
  const mesh = new Mesh(new SphereGeometry(300, 48, 24), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return { u, mesh };
}
