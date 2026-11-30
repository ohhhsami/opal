// The stage: one WebGL canvas, a white floor under a near-white sky, two lights, and the clock everything moves by.
// Unlit flat bodies, no shadows, nothing after the draw: the look is in the shapes and their outlines.
import * as THREE from "three";
import { WORLD } from "@egg/schema/world";
import { CAMERA, STYLE, VIEW, clamp } from "./config.ts";
import type { Billboard, Ctx, Events, Pickable, Services } from "./ctx.ts";

const LAYERS = ["decor", "pillars", "lines", "tags", "things", "people", "anchors", "screens", "visitors", "player", "trails", "routes", "effects"] as const;

export function createStage(canvas: HTMLCanvasElement, ui: HTMLElement, opened: { inEgg: boolean; token: string | null; own: string | null }): Ctx {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(STYLE.background);
  scene.fog = new THREE.Fog(STYLE.fog, WORLD.fogNear, WORLD.fogFar);
  const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, Math.max(CAMERA.far, WORLD.fogFar + 640));
  camera.rotation.order = "YXZ";

  const sky = new THREE.HemisphereLight("#ffffff", "#ffe8f8", 1.48);
  sky.position.set(0, 180, 0);
  const sun = new THREE.DirectionalLight("#fff4be", 1.16);
  sun.position.set(120, 280, 80);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(2400, 96), new THREE.MeshBasicMaterial({ color: STYLE.ground }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -2;
  const root = new THREE.Group();
  scene.add(sky, sun, ground, root);
  const layers = Object.fromEntries(LAYERS.map((name) => { const g = new THREE.Group(); g.name = name; root.add(g); return [name, g]; })) as Ctx["layers"];

  const frames: ((dt: number, t: number) => void)[] = [];
  const handlers = new Map<string, ((payload: never) => void)[]>();
  const escapes: (() => boolean)[] = [];
  const billboards = new Set<Billboard>();
  const toastEl = document.createElement("div");
  toastEl.className = "toast";
  toastEl.hidden = true;
  toastEl.setAttribute("role", "status");
  ui.append(toastEl);
  let toastTimer = 0;

  const ctx: Ctx = {
    canvas, ui, renderer, scene, camera, layers,
    me: { pos: new THREE.Vector3(0, 76, 156), yaw: 0, pitch: 0.66, radius: VIEW.radius, moving: false, rooted: false, firstPerson: 0, look: "", driver: null, limits: { minX: -Infinity, maxX: Infinity, minY: CAMERA.minY, maxY: CAMERA.maxY, minZ: -Infinity, maxZ: Infinity } },
    meta: null, t: 0, dt: 0, own: opened.own, inEgg: opened.inEgg, token: opened.token, narrow: innerWidth < 780,
    frame: (fn) => void frames.push(fn),
    on: (event, fn) => void handlers.set(event, [...(handlers.get(event) ?? []), fn as (payload: never) => void]),
    emit: <K extends keyof Events>(event: K, payload: Events[K]) => { for (const fn of handlers.get(event) ?? []) (fn as (p: Events[K]) => void)(payload); },
    onEscape: (fn) => void escapes.unshift(fn),
    pickables: new Set<Pickable>(),
    billboard(texture, width, height, opts = {}) {
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: opts.opacity ?? 1, fog: opts.fog ?? false, depthTest: opts.depthTest ?? true, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material) as Billboard;
      mesh.scale.set(width, height, 1);
      mesh.renderOrder = opts.order ?? 0;
      billboards.add(mesh);
      return mesh;
    },
    drop(object) {
      object.traverse((node) => {
        billboards.delete(node as Billboard);
        const mesh = node as THREE.Mesh;
        mesh.geometry?.dispose();
        for (const material of mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : []) {
          (material as THREE.MeshBasicMaterial).map?.dispose();
          material.dispose();
        }
      });
      for (const p of ctx.pickables) { let o: THREE.Object3D | null = p.mesh; while (o && o !== object) o = o.parent; if (o) ctx.pickables.delete(p); }
      object.parent?.remove(object);
    },
    toast(text, ms = 3600) {
      toastEl.textContent = text;
      toastEl.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => { toastEl.hidden = true; }, ms);
    },
    fadeAt: (distance, near = WORLD.fogNear * 0.46) => 1 - clamp((distance - near) / (WORLD.fogFar - near), 0, 1),
    use: {} as Services,
  };

  const resize = (): void => {
    const width = canvas.clientWidth || innerWidth;
    const height = Math.max(320, canvas.clientHeight || innerHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    ctx.narrow = width < 780;
    ctx.emit("resize", { width, height });
  };
  addEventListener("resize", resize);
  resize();

  addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    for (const fn of escapes) if (fn()) { e.preventDefault(); return; }
  });

  // Flat pictures are turned to the view by copying its turn, undone by their parent's.
  const parentTurn = new THREE.Quaternion();
  const clock = new THREE.Clock();
  const tick = (): void => {
    ctx.dt = Math.min(0.05, clock.getDelta());
    ctx.t += ctx.dt;
    for (const fn of frames) fn(ctx.dt, ctx.t);
    for (const b of billboards) {
      if (!b.visible || !b.parent) continue;
      b.parent.getWorldQuaternion(parentTurn);
      b.quaternion.copy(parentTurn.invert()).multiply(camera.quaternion);
    }
    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return ctx;
}
