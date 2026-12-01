// The stage the looks are shown on: the world's own light (plan/35-world.md) at the size of a table. White all
// round, one soft key, a rose light from behind and from below, and a floor that shows only shadows, in colour.
import { cameraPosition, dot, float, mix, normalize, positionWorld, smoothstep, time, vec3 } from "three/tsl";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { BackSide, Color, DirectionalLight, HemisphereLight, Mesh, MeshBasicNodeMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowNodeMaterial, SphereGeometry, VSMShadowMap, WebGPURenderer } from "three/webgpu";
import type { Node } from "three/webgpu";

/** The world's pools of pastel light in the air, as directions (plan/35-world.md). White at the horizon and below. */
const POOLS = [
  { at: [0.7, 0.42, -0.6], colour: "#ffd0e6", wide: 0.62, turn: 0.011 },
  { at: [-0.75, 0.5, -0.4], colour: "#dcd6ff", wide: 0.7, turn: -0.008 },
  { at: [0.1, 0.78, 0.6], colour: "#d2ecff", wide: 0.66, turn: 0.006 },
  { at: [-0.4, 0.3, 0.86], colour: "#fff0c4", wide: 0.5, turn: 0.013 },
  { at: [0.9, 0.26, 0.4], colour: "#d4f6e8", wide: 0.46, turn: -0.01 },
] as const;

function air(): Mesh {
  const ray = normalize(positionWorld.sub(cameraPosition));
  const white = vec3(1, 1, 1);
  let sky: Node<"vec3"> = white;
  for (const pool of POOLS) {
    const a = time.mul(pool.turn);
    const [x, y, z] = pool.at;
    const to = normalize(vec3(a.cos().mul(x).sub(a.sin().mul(z)), float(y), a.sin().mul(x).add(a.cos().mul(z))));
    const near = smoothstep(float(1 - pool.wide), float(1), dot(ray, to));
    sky = mix(sky, vec3(...new Color(pool.colour).toArray()), near.mul(near).mul(0.82));
  }
  const material = new MeshBasicNodeMaterial({ side: BackSide, depthTest: false, depthWrite: false, fog: false });
  material.colorNode = mix(white, sky, smoothstep(float(0.02), float(0.5), ray.y));
  const ball = new Mesh(new SphereGeometry(1, 48, 32), material);
  ball.scale.setScalar(300);
  ball.frustumCulled = false;
  ball.renderOrder = -100;
  return ball;
}

export type Stage = {
  scene: Scene;
  camera: PerspectiveCamera;
  renderer: WebGPURenderer;
  /** Stands the view `far` back and `tall` times that up, looking at the middle. */
  frame(far: number, tall: number, fov: number, at?: number): void;
  /** Runs `each` before every picture, with the time in seconds, and counts the pictures drawn. */
  run(each: (t: number, dt: number) => void): void;
  /** Pictures a second, over the last second. */
  rate: number;
  /** What one picture took on the processor over the last second, in milliseconds: moving everyone, then drawing them. */
  cost: { move: number; draw: number };
};

export async function makeStage(canvas: HTMLCanvasElement): Promise<Stage> {
  const renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL: true });
  await renderer.init();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = VSMShadowMap;
  renderer.setClearColor(0xffffff, 1);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer as never);
  scene.environment = pmrem.fromScene(new RoomEnvironment() as never, 0.04).texture;
  scene.environmentIntensity = 0.34;
  const key = new DirectionalLight(0xffffff, 0.5 * Math.PI);
  key.position.set(-3.5, 12, 6.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 50 });
  key.shadow.radius = 10;
  key.shadow.bias = -0.0004;
  const back = new DirectionalLight("#fff0f8", 0.4 * Math.PI);
  back.position.set(4.5, 3.4, -6.5);
  scene.add(key, back, new HemisphereLight("#f4f2ff", "#ffe1f0", 0.38 * Math.PI));
  const shade = new ShadowNodeMaterial({ transparent: true, opacity: 0.42 });
  shade.color.set("#8a7dff");
  const floor = new Mesh(new PlaneGeometry(80, 80), shade);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor, air());

  const camera = new PerspectiveCamera(30, 1, 0.1, 400);
  let view = { far: 13.5, tall: 0.42, fov: 30, at: 0.45 };
  const fit = () => {
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = view.fov;
    camera.position.set(0, view.far * view.tall + 0.4, view.far);
    camera.lookAt(0, view.at, 0);
    camera.updateProjectionMatrix();
  };
  addEventListener("resize", fit);
  fit();

  const stage: Stage = {
    scene,
    camera,
    renderer,
    rate: 0,
    cost: { move: 0, draw: 0 },
    frame(far, tall, fov, at = 0.45) {
      view = { far, tall, fov, at };
      fit();
    },
    run(each) {
      let last = 0;
      let since = 0;
      let drawn = 0;
      const spent = { move: 0, draw: 0 };
      renderer.setAnimationLoop((now) => {
        const t = now / 1000;
        const began = performance.now();
        each(t, Math.min(0.1, t - last));
        const moved = performance.now();
        last = t;
        renderer.render(scene, camera);
        spent.move += moved - began;
        spent.draw += performance.now() - moved;
        drawn += 1;
        if (t - since >= 1) {
          stage.rate = drawn / (t - since);
          stage.cost = { move: spent.move / drawn, draw: spent.draw / drawn };
          spent.move = spent.draw = 0;
          drawn = 0;
          since = t;
        }
      });
    },
  };
  return stage;
}
