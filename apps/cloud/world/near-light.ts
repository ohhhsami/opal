// A lamp lights only what is within its reach, but the renderer works its light out on every lit surface in view,
// near or far, lit or dark. With nine lamps by night that was a quarter of each frame, spent on surfaces no lamp
// touches. A lamp made near works its light out only on what it reaches, and not at all while it is dark: the
// picture is the same.
import type * as THREE from "three";
import { If, renderGroup, uniform } from "three/tsl";
import { PointLightNode } from "three/webgpu";
import type { NodeBuilder, NodeFrame } from "three/webgpu";

class NearLightNode extends PointLightNode {
  static override get type(): string { return "NearLightNode"; }
  /** How far the lamp reaches now: nothing while it is dark. */
  private reach = uniform(0).setGroup(renderGroup);

  override update(frame: NodeFrame): void {
    super.update(frame);
    const light = this.light as THREE.PointLight;
    this.reach.value = light.intensity > 0 ? light.distance || 1e9 : 0;
  }

  override setup(builder: NodeBuilder): void {
    If(this.getLightVector(builder).length().lessThan(this.reach), () => { super.setup(builder); });
  }
}

/** Makes a lamp one that is worked out only where it reaches. Before it is first drawn. */
export function near<T extends THREE.PointLight>(light: T): T {
  (light as unknown as { _lightNode: unknown })._lightNode = NearLightNode;
  return light;
}
