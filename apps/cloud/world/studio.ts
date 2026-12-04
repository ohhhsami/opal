// The studio the world stands in, which is the room's at the size of a city (plan/15-spatial-shell.md): a field of
// pastel light all round, one soft key light, reflections from a soft room, and a floor that shows only shadows,
// in colour. Nothing here is grey: far things go to white, and a shadow runs from a warm hue to a cool one.
import * as THREE from "three";
import { Fn, cameraPosition, dot, exp, float, int, interleavedGradientNoise, mix, normalize, positionWorld, reference, screenCoordinate, sin, smoothstep, texture, time, uniform, uv, vec2, vec3, vogelDiskSample } from "three/tsl";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { MeshBasicNodeMaterial, PMREMGenerator } from "three/webgpu";
import type { Node } from "three/webgpu";
import { WORLD } from "@egg/schema/world";
import { STYLE } from "./config.ts";
import type { Ctx } from "./ctx.ts";
import { ROOM_COLORS, shadowColour } from "./egg.ts";
import { watchAppearance } from "../frame/appearance.ts";
import { auroraMap } from "./aurora.ts";
import { routeLanterns, type RoomSize } from "./lanterns.ts";
import { worldLamps } from "./night-lamps.ts";
import { LIGHT, mats } from "./stuff.ts";

/** Where the key light stands from what it lights: above and in front, a little to the left. The room's own. */
const KEY = new THREE.Vector3(-3.5, 12, 6.5).normalize();
/**
 * The room is only ever seen from the front. A world is seen from every side, so a second, weaker light stands
 * opposite the key, low and tinted rose, and throws no shadow: the far side of a thing is lit in colour, not left grey.
 */
const BACK = new THREE.Vector3(4.5, 3.4, -6.5).normalize();
const LIGHTS = { key: 0.5, fill: 0.38, back: 0.4, room: 0.34 } as const;
const BELOW = "#ffe1f0";
/** The shadow map covers this far each way round the person, and further as they climb. */
const REACH = { least: 210, perHeight: 0.9, most: 520, step: 30 } as const;
/** `radius` is how wide a shadow's soft edge is, in texels of the map, and `taps` how many looks at the map make it. */
const SHADOW = { size: 2048, radius: 7.5, taps: 16, near: 180, far: 1250, back: 640 } as const;
/** The pools of light in the air, as directions, and how wide each spreads. */
const POOLS = [
  { at: [0.7, 0.42, -0.6], colour: "#ffd0e6", wide: 0.62, turn: 0.011 },
  { at: [-0.75, 0.5, -0.4], colour: "#dcd6ff", wide: 0.7, turn: -0.008 },
  { at: [0.1, 0.78, 0.6], colour: "#d2ecff", wide: 0.66, turn: 0.006 },
  { at: [-0.4, 0.3, 0.86], colour: "#fff0c4", wide: 0.5, turn: 0.013 },
  { at: [0.9, 0.26, 0.4], colour: "#d4f6e8", wide: 0.46, turn: -0.01 },
] as const;

/**
 * How a shadow's edge is softened: many looks at the shadow map on a disc round the point, the disc turned by a
 * different amount at every pixel so the steps between looks melt into a fine grain. The renderer's own soft
 * shadows keep their depths as half floats, which over a city's depth cannot tell a creature from the ground.
 */
const softEdge = Fn(({ depthTexture, shadowCoord, shadow }: { depthTexture: THREE.Texture; shadowCoord: Node<"vec3">; shadow: THREE.LightShadow }) => {
  const texel = vec2(1).div(reference("mapSize", "vec2", shadow));
  const wide = reference("radius", "float", shadow).mul(texel);
  const turn = interleavedGradientNoise(screenCoordinate.xy).mul(6.28318530718);
  let lit: Node<"float"> = float(0);
  for (let i = 0; i < SHADOW.taps; i += 1) {
    // A depth map looked at with a compare gives back how lit the point is, as one number.
    lit = lit.add(texture(depthTexture, shadowCoord.xy.add(vogelDiskSample(int(i), int(SHADOW.taps), turn).mul(wide))).compare(shadowCoord.z) as unknown as Node<"float">);
  }
  return lit.div(SHADOW.taps);
});

/** The light field: sky above, floor below, drawn on one great ball round the view. Both go to white at the horizon. */
function backdrop() {
  const night = uniform(0);
  const ray = normalize(positionWorld.sub(cameraPosition));
  const white = vec3(...new THREE.Color(STYLE.fog).toArray());
  // The air: each pool is a soft patch of pastel that wanders slowly round the sky.
  let air: Node<"vec3"> = white;
  for (const pool of POOLS) {
    const a = time.mul(pool.turn);
    const [x, y, z] = pool.at;
    const to = normalize(vec3(a.cos().mul(x).sub(a.sin().mul(z)), float(y), a.sin().mul(x).add(a.cos().mul(z))));
    const near = smoothstep(float(1 - pool.wide), float(1), dot(ray, to));
    air = mix(air, vec3(...new THREE.Color(pool.colour).toArray()), near.mul(near).mul(0.82));
  }
  const horizon = mix(white, vec3(...new THREE.Color("#202139").toArray()), night);
  const airColour = mix(air, texture(auroraMap(), uv()).rgb, night);
  const sky = mix(horizon, airColour, smoothstep(float(0.005), float(0.27), ray.y));
  // The floor: where the ray meets the ground, large pools of the same pastels lie still, so flying over them is felt.
  const down = ray.y.negate().max(0.0001);
  const reach = cameraPosition.y.max(1).div(down);
  const at = cameraPosition.xz.add(ray.xz.mul(reach));
  const p = sin(at.x.mul(0.0052).add(sin(at.y.mul(0.0041)).mul(1.4))).mul(0.5).add(0.5);
  const q = sin(at.y.mul(0.0047).add(sin(at.x.mul(0.0033).add(1.7)).mul(1.6)).add(2.2)).mul(0.5).add(0.5);
  const r = sin(at.x.add(at.y).mul(0.0029).add(4.1)).mul(0.5).add(0.5);
  let floor: Node<"vec3"> = mix(vec3(1, 1, 1), vec3(...new THREE.Color("#ffe3f0").toArray()), p.mul(p).mul(0.55));
  floor = mix(floor, vec3(...new THREE.Color("#e0e6ff").toArray()), q.mul(q).mul(0.55));
  floor = mix(floor, vec3(...new THREE.Color("#fff4d6").toArray()), r.pow(3).mul(0.5));
  const nightFloor = mix(vec3(...new THREE.Color("#101222").toArray()), vec3(...new THREE.Color("#292440").toArray()), q.mul(p));
  const ground = mix(mix(floor, nightFloor, night), horizon, exp(reach.mul(-1 / 470)).oneMinus());
  const material = new MeshBasicNodeMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false });
  material.colorNode = mix(ground, sky, smoothstep(float(-0.004), float(0.004), ray.y));
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), material);
  ball.scale.setScalar(1800);
  ball.frustumCulled = false;
  ball.renderOrder = -100;
  return { ball, night };
}

/**
 * How a place may change the studio it stands in: the colour things go to far off, whether the light field shows
 * (a place with a sky of its own hides it), and how strong and what colour the key light and the fill are.
 * Anything left out is the world's own.
 */
export type StudioLook = { fog?: string; fogNear?: number; fogFar?: number; field?: boolean; creatureNight?: boolean; room?: RoomSize; key?: string; keyPower?: number; fill?: string; fillBelow?: string; fillPower?: number };
export type Studio = { frame(dt: number, t: number): void; tint(look: StudioLook): void };

export function createStudio(ctx: Ctx): Studio {
  const { scene, renderer, camera } = ctx;
  scene.background = null;
  renderer.setClearColor(new THREE.Color(STYLE.background), 1);
  scene.fog = new THREE.Fog(STYLE.fog, WORLD.fogNear, WORLD.fogFar);

  const key = new THREE.DirectionalLight(0xffffff, LIGHTS.key * Math.PI);
  key.castShadow = true;
  key.shadow.mapSize.set(SHADOW.size, SHADOW.size);
  key.shadow.radius = SHADOW.radius;
  key.shadow.bias = -0.0002;
  (key.shadow as unknown as { filterNode: unknown }).filterNode = softEdge;
  key.shadow.camera.near = SHADOW.near;
  key.shadow.camera.far = SHADOW.far;
  // The fill carries a little of the light's own colour, so the shaded side of a thing is coloured too.
  const fillOwn = new THREE.Color("#ffffff").lerp(shadowColour(LIGHT), 0.2);
  // From above the fill is that; from below it is rose, as if thrown back by the floor: an underside is never grey.
  const fill = new THREE.HemisphereLight(fillOwn, BELOW, LIGHTS.fill * Math.PI);
  const back = new THREE.DirectionalLight("#fff0f8", LIGHTS.back * Math.PI);
  back.target = key.target;

  // The floor draws only where a shadow falls, in the shadow's own colours. Everywhere else the light field shows.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mats.shade());
  floor.rotation.x = -Math.PI / 2;
  floor.scale.setScalar(4200);
  floor.receiveShadow = true;
  floor.renderOrder = -10;

  const { ball: sky, night } = backdrop();
  const lamps = worldLamps(ctx);
  const routes = routeLanterns(ctx);
  scene.add(key, key.target, fill, back, floor, sky);

  // Studio reflections, so pearl and lacquer have something real to show.
  try {
    const pmrem = new PMREMGenerator(renderer as never);
    scene.environment = pmrem.fromScene(new RoomEnvironment() as never, 0.04).texture;
    scene.environmentIntensity = LIGHTS.room;
    pmrem.dispose();
  } catch { /* without reflections everything is still lit by the key and the fill */ }

  const focus = new THREE.Vector3();
  let reach = 0;
  let look: StudioLook = {};
  let darkMode = false;
  function tint(next: StudioLook) {
    look = next;
    const field = look.field ?? true;
    const dark = field && darkMode;
    const fog = scene.fog as THREE.Fog;
    fog.color.set(look.fog ?? (dark ? "#202139" : STYLE.fog));
    fog.near = look.fogNear ?? WORLD.fogNear;
    fog.far = look.fogFar ?? WORLD.fogFar;
    renderer.setClearColor(fog.color, 1);
    sky.visible = field;
    night.value = dark ? 1 : 0;
    scene.userData.creatureNight = dark || look.creatureNight === true;
    scene.environmentIntensity = dark ? ROOM_COLORS.dark.environment : LIGHTS.room;
    mats.setDark(dark);
    lamps.show(dark);
    routes.show(dark, look.room);
    key.color.set(look.key ?? (dark ? "#cbdbff" : "#ffffff"));
    key.intensity = (dark ? ROOM_COLORS.dark.key : LIGHTS.key) * Math.PI * (look.keyPower ?? 1);
    if (look.fill || dark) fill.color.set(look.fill ?? "#b8cfff"); else fill.color.copy(fillOwn);
    fill.groundColor.set(look.fillBelow ?? (dark ? "#655588" : BELOW));
    fill.intensity = (dark ? ROOM_COLORS.dark.fill : LIGHTS.fill) * Math.PI * (look.fillPower ?? 1);
    back.color.set(dark ? "#a69dfc" : "#fff0f8");
    back.intensity = (dark ? 0.14 : LIGHTS.back) * Math.PI * (look.fillPower ?? 1);
  }
  watchAppearance((dark) => { darkMode = dark; tint(look); });
  return {
    tint,
    frame() {
      lamps.frame();
      routes.frame();
      // The shadows follow the person, in whole steps so they do not shimmer, and spread as the person climbs.
      const me = ctx.me.pos;
      const want = Math.min(REACH.most, REACH.least + Math.max(0, me.y - 40) * REACH.perHeight);
      const stepped = Math.ceil(want / REACH.step) * REACH.step;
      if (stepped !== reach) {
        reach = stepped;
        const c = key.shadow.camera;
        c.left = c.bottom = -reach;
        c.right = c.top = reach;
        c.updateProjectionMatrix();
      }
      const grain = (reach * 2) / SHADOW.size * 8;
      focus.set(Math.round(me.x / grain) * grain, 0, Math.round(me.z / grain) * grain);
      key.target.position.copy(focus);
      key.target.updateMatrixWorld();
      key.position.copy(focus).addScaledVector(KEY, SHADOW.back);
      back.position.copy(focus).addScaledVector(BACK, SHADOW.back);
      floor.position.set(focus.x, 0, focus.z);
      sky.position.copy(camera.position);
    },
  };
}
