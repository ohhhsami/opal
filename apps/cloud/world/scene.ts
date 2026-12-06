// The stage: one canvas drawn by Egg's own renderer (three's WebGPURenderer, on its WebGL 2 backend), the studio
// that lights it (studio.ts), and the clock everything moves by. The look is Egg's: lit, sculpted, soft shadows.
import * as THREE from "three";
import { PCFShadowMap, WebGPURenderer } from "three/webgpu";
import { WORLD } from "@egg/schema/world";
import { CAMERA, VIEW, clamp } from "./config.ts";
import type { Billboard, Ctx, Events, Pickable, Services } from "./ctx.ts";
import { BUILT_IN_ANIMALS } from "@egg/schema/creature";
import { sculpt } from "./egg.ts";
import { showing } from "./standing.ts";
import { displayLights } from "./display-light.ts";
import { lateShaders } from "./late-shaders.ts";
import { createStudio } from "./studio.ts";
import { shared } from "./stuff.ts";

const LAYERS = ["decor", "pillars", "lines", "tags", "things", "people", "anchors", "screens", "visitors", "player", "trails", "routes", "effects"] as const;

export async function createStage(canvas: HTMLCanvasElement, ui: HTMLElement, opened: { inEgg: boolean; token: string | null; own: string | null }): Promise<{ ctx: Ctx; draw(): void }> {
  // The owner asked for WebGL: the renderer is the room's, held to its WebGL 2 backend.
  const renderer = new WebGPURenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance", forceWebGL: true });
  await renderer.init();
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  lateShaders(renderer);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, Math.max(CAMERA.far, WORLD.fogFar + 640));
  camera.rotation.order = "YXZ";
  const root = new THREE.Group();
  scene.add(root);
  const layers = Object.fromEntries(LAYERS.map((name) => { const g = new THREE.Group(); g.name = name; root.add(g); return [name, g]; })) as Ctx["layers"];

  const frames: ((dt: number, t: number) => void)[] = [];
  const handlers = new Map<string, ((payload: never) => void)[]>();
  const escapes: (() => boolean)[] = [];
  const billboards = new Set<THREE.Object3D>();
  const warmed: THREE.Object3D[] = [];
  let warming: Promise<void> = Promise.resolve();
  const toastEl = document.createElement("div");
  toastEl.className = "toast";
  toastEl.hidden = true;
  toastEl.setAttribute("role", "status");
  ui.append(toastEl);
  let toastTimer = 0;

  const ctx: Ctx = {
    canvas, ui, renderer, scene, camera, layers, displays: displayLights(scene),
    me: { pos: new THREE.Vector3(0, 40, 120), crown: new THREE.Vector3(), yaw: 0, pitch: 0.3, radius: VIEW.radius, moving: false, rooted: false, firstPerson: 0, look: "", driver: null, limits: { minX: -Infinity, maxX: Infinity, minY: CAMERA.minY, maxY: CAMERA.maxY, minZ: -Infinity, maxZ: Infinity } },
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
    facing(object) {
      billboards.add(object);
      return object;
    },
    drop(object) {
      object.traverse((node) => {
        billboards.delete(node);
        const mesh = node as THREE.Mesh;
        // What is marked as shared (a sculpture, a material of Egg's) belongs to everyone and outlives this.
        if ((mesh as THREE.InstancedMesh).isInstancedMesh) (mesh as THREE.InstancedMesh).dispose();
        if (mesh.geometry && !mesh.geometry.userData.shared) mesh.geometry.dispose();
        for (const material of mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : []) {
          if (material.userData.shared) continue;
          (material as THREE.MeshBasicMaterial).map?.dispose();
          material.dispose();
        }
      });
      for (const p of ctx.pickables) { let o: THREE.Object3D | null = p.mesh; while (o && o !== object) o = o.parent; if (o) ctx.pickables.delete(p); }
      object.parent?.remove(object);
    },
    async warm(object) {
      object.traverse((node) => { node.frustumCulled = false; });
      // A shader is thrown away when nothing uses it any more, so what was warmed is kept, undrawn.
      warmed.push(object);
      // One at a time: three keeps one place for what it is writing, and two at once leave the picture stuck.
      const before = warming;
      let free = (): void => undefined;
      warming = new Promise((done) => { free = done; });
      await before;
      // A shader is written for the lights there are, so these are written under the scene's own.
      try { await renderer.compileAsync(object, camera, scene); } catch { /* It is written when it is first drawn instead. */ }
      free();
    },
    toast(text, ms = 3600) {
      toastEl.textContent = text;
      toastEl.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => { toastEl.hidden = true; }, ms);
    },
    fadeAt: (distance, near = WORLD.fogNear * 0.46) => 1 - clamp((distance - near) / (WORLD.fogFar - near), 0, 1),
    tint: () => undefined,
    use: {} as Services,
  };

  const studio = createStudio(ctx);
  ctx.tint = studio.tint;
  // The ten creatures are sculpted before anything is shown, one at a time with a breath between, so the first of a
  // kind to appear never stalls a frame. Their shapes are everyone's.
  for (const species of BUILT_IN_ANIMALS) {
    const made = sculpt(species);
    for (const shape of [made.body, made.head, made.tail, made.arm, made.foot]) if (shape) shared(shape);
    await new Promise((done) => setTimeout(done, 0));
  }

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
  const clock = new THREE.Timer();
  const failed = new Set<unknown>();
  let opening = true;
  const tick = (): void => {
    clock.update();
    ctx.dt = Math.min(0.05, clock.getDelta());
    ctx.t += ctx.dt;
    // One part that throws must not stop the clock for the rest: it is said once, and the frame goes on.
    for (const fn of frames) {
      try { fn(ctx.dt, ctx.t); } catch (e) { if (opening) throw e; if (!failed.has(fn)) { failed.add(fn); console.error("A part of the world failed in its frame", e); } }
    }
    for (const b of billboards) {
      if (!b.parent || !showing(b)) continue;
      b.parent.getWorldQuaternion(parentTurn);
      b.quaternion.copy(parentTurn.invert()).multiply(camera.quaternion);
    }
    try {
      ctx.displays.frame(camera.position);
      studio.frame(ctx.dt, ctx.t);
      renderer.render(scene, camera);
    } catch (e) {
      if (opening) throw e;
      if (!failed.has(tick)) { failed.add(tick); console.error("The world could not be drawn", e); }
    }
    opening = false;
    requestAnimationFrame(tick);
  };
  return { ctx, draw: tick };
}
