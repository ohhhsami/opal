import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import { mix, positionWorld, sin, smoothstep, uniform } from "three/tsl";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { AmbientLight, Color, DirectionalLight, Fog, Mesh, PlaneGeometry, PMREMGenerator, ShadowNodeMaterial, Vector3 } from "three/webgpu";
import { D_FOCUS } from "../engine/constants.ts";
import type { Engine } from "../engine/engine.ts";
import { makeNightLamps } from "./night-lamps.ts";
import { shadowColour, shifted } from "./shadowColour.ts";

export { shadowColour } from "./shadowColour.ts";

import { ROOM_COLORS } from "./room-colors.ts";
export { ROOM_COLORS };

const DAWN = new Color("#9dbfff");
const SUNSET = new Color("#ffab73");
const LIGHT_OFFSET = new Vector3(-3.5, 12, 6.5);
/** The direction toward the key light. Panels shade themselves by it. */
export const LIGHT_DIR = LIGHT_OFFSET.clone().normalize();
const fwd = new Vector3();
const focus = new Vector3();

/**
 * The studio: one soft key light from above and in front, and nothing behind it, so the app's light field is
 * the room. The floor is a shadow catcher: it shows only where something casts a shadow, and the shadow is
 * the egg's accent colour rather than grey.
 */
export function Studio({ engine, dark, accent, solarTint }: { solarTint: number; engine: Engine; dark: boolean; accent: string }) {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);

  const parts = useMemo(() => {
    const key = new DirectionalLight(0xffffff, 0.3);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const cam = key.shadow.camera;
    cam.left = cam.bottom = -9;
    cam.right = cam.top = 9;
    cam.near = 1;
    cam.far = 40;
    key.shadow.radius = 22;
    key.shadow.blurSamples = 28;
    key.shadow.bias = -0.0004;
    const fill = new AmbientLight(0xffffff, 0.8);
    // Draws only where a shadow falls, in the shadow's own colour. Everywhere else the white room shows through.
    const shadowMaterial = new ShadowNodeMaterial({ transparent: true, opacity: 0.5, fog: true, depthWrite: false });
    // A shadow is not one colour. Like light through glass it runs from a warm hue to a cool one across the floor.
    const warm = uniform(new Color("#ff9ab0"));
    const mid = uniform(new Color("#8a7dff"));
    const cool = uniform(new Color("#5cc8ff"));
    const drift = positionWorld.x.mul(0.34).add(positionWorld.z.mul(0.21));
    const a = smoothstep(-1, 1, sin(drift));
    const b = smoothstep(-1, 1, sin(drift.mul(0.61).add(2.1)));
    shadowMaterial.colorNode = mix(mix(mid, warm, a.mul(0.75)), cool, b.mul(0.6));
    const floor = new Mesh<PlaneGeometry, ShadowNodeMaterial>(new PlaneGeometry(240, 240), shadowMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    // The shadows are laid down before anything that floats above them.
    floor.renderOrder = -10;
    return { key, fill, floor, shadowMaterial, warm, mid, cool };
  }, []);

  useEffect(() => {
    const c = dark ? ROOM_COLORS.dark : ROOM_COLORS.light;
    // The room is clear, light or dark: the app's own light field shows through, and the floor only holds shadows.
    scene.background = null;
    scene.userData.creatureNight = dark;
    scene.environmentIntensity = c.environment;
    (gl as unknown as { setClearColor(color: number, alpha: number): void }).setClearColor(dark ? 0x000000 : 0xffffff, 0);
    scene.fog = new Fog(c.room, 8, 30);
    parts.floor.material = parts.shadowMaterial;
    shadowColour(accent, parts.mid.value);
    shifted(accent, 0.2, parts.warm.value);
    shifted(accent, -0.14, parts.cool.value);
    // At night a shadow is the deepest part of the same colour.
    if (dark) for (const u of [parts.mid, parts.warm, parts.cool]) u.value.multiplyScalar(0.003);
    parts.shadowMaterial.opacity = dark ? 0.55 : 0.5;
    // The fill carries a little of the accent, so the shaded side of an object is coloured too.
    parts.fill.color.set("#ffffff");
    if (!dark) parts.fill.color.lerp(shadowColour(accent), 0.3);
    const dawn = Math.max(0, -solarTint), sunset = Math.max(0, solarTint);
    parts.fill.color.lerp(DAWN, dawn * 0.7).lerp(SUNSET, sunset * 0.42);
    parts.key.color.set("#ffffff").lerp(SUNSET, sunset * 0.7);
    // three's lights are physical: a white surface under intensity pi reads as 1.
    parts.key.intensity = c.key * Math.PI;
    parts.fill.intensity = (c.fill + 0.16 * dawn) * Math.PI;
  }, [scene, gl, parts, dark, accent, solarTint]);

  // Studio reflections: objects are lit by a soft room, so gloss and pearl have something real to show.
  useEffect(() => {
    let texture: { dispose(): void } | null = null;
    try {
      const pmrem = new PMREMGenerator(gl as never);
      const env = pmrem.fromScene(new RoomEnvironment() as never, 0.04);
      scene.environment = env.texture;
      texture = env;
      pmrem.dispose();
    } catch { /* without reflections the objects are still lit by the key and fill */ }
    return () => { scene.environment = null; texture?.dispose(); };
  }, [scene, gl]);

  useEffect(
    () => () => {
      parts.floor.geometry.dispose();
      parts.shadowMaterial.dispose();
      parts.key.shadow.dispose();
    },
    [parts],
  );

  // The shadow map follows the camera's point of focus, in half-metre steps so it does not shimmer.
  useFrame(() => {
    fwd.set(0, 0, -1).applyQuaternion(engine.camera.quaternion);
    focus.copy(engine.camera.position).addScaledVector(fwd, D_FOCUS);
    focus.set(Math.round(focus.x * 2) / 2, 0, Math.round(focus.z * 2) / 2);
    parts.key.target.position.copy(focus);
    parts.key.target.updateMatrixWorld();
    parts.key.position.copy(focus).add(LIGHT_OFFSET);
  });

  return (
    <>
      <primitive object={parts.key} />
      <primitive object={parts.fill} />
      <primitive object={parts.floor} />
    </>
  );
}

/** Only mounted while the dark room is in view. Shared figure shaders read this scene's sources. */
export function StudioLamps({ reach }: { reach: number }) {
  const scene = useThree((s) => s.scene);
  const lamps = useMemo(() => makeNightLamps(reach), [reach]);
  useLayoutEffect(() => {
    scene.userData.studioLamps = lamps.lights;
    return () => { delete scene.userData.studioLamps; lamps.dispose(); };
  }, [scene, lamps]);
  return <primitive object={lamps.group} />;
}
