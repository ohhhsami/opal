// What draws the trails (bits.ts, ribbon.ts): one object of bits, a square that faces you for each, cut to its
// shape where it is drawn, and one mesh of ribbons. Unlit, so they keep their colour. No React here: the room
// (`Trails.tsx`) and the demo's gallery both use it.
import { abs, attribute, dot, fract, fwidth, instancedDynamicBufferAttribute, length, max, min, select, smoothstep, step, uv, varying, vec2 } from "three/tsl";
import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, Mesh, MeshBasicNodeMaterial, Sprite, SpriteNodeMaterial } from "three/webgpu";
import type { Node } from "three/webgpu";
import { buffers, fill, isRibbon, SEGMENTS } from "./bits.ts";
import type { Eye, Trace } from "./bits.ts";
import { ribbonBuffers, ribbonIndex, ribbons } from "./ribbon.ts";

type F = Node<"float">;

/** How far a point of a bit's square is outside each shape, in the order `TRAIL_SHAPES` has them. The square runs from -1 to 1. */
function shapes(x: F, y: F): F[] {
  const ax = abs(x), ay = abs(y);
  const dotted = length(vec2(x, y)).sub(0.86);
  const square = max(ax, ay).sub(0.74);
  const ty = y.add(0.2);
  const triangle = max(ax.mul(0.866).add(ty.mul(0.5)), ty.negate()).sub(0.42);
  const diamond = ax.add(ay).mul(0.7071).sub(0.6);
  const plus = min(max(ax.sub(0.26), ay.sub(0.86)), max(ay.sub(0.26), ax.sub(0.86)));
  const dash = max(ax.sub(0.9), ay.sub(0.2));
  // An arrowhead that points the way it went.
  const chevron = max(abs(x.add(ay.mul(0.75)).sub(0.4)).mul(0.8).sub(0.2), ay.sub(0.82));
  // The lower half of a ring.
  const ay2 = y.sub(0.35);
  const arc = max(abs(length(vec2(x, ay2)).sub(0.62)).sub(0.17), ay2);
  const wave = abs(fract(x.add(0.25)).mul(2).sub(1)).sub(0.5).mul(0.9);
  const zigzag = max(abs(y.sub(wave)).mul(0.49).sub(0.15), ax.sub(0.9));
  // A drop with its point up: a round end and a fine one, and the straight sides between them.
  const R1 = 0.5, R2 = 0.03, H = 1.22;
  const b = (R1 - R2) / H, a = Math.sqrt(1 - b * b);
  const qy = y.add(0.4);
  const k = dot(vec2(ax, qy), vec2(-b, a));
  const drop = select(k.lessThan(0), length(vec2(ax, qy)).sub(R1), select(k.greaterThan(a * H), length(vec2(ax, qy.sub(H))).sub(R2), dot(vec2(ax, qy), vec2(a, b)).sub(R1)));
  // Two arcs that meet in a point at each end.
  const petal = length(vec2(ax.add(0.55), y)).sub(1);
  return [dotted, square, triangle, diamond, plus, dash, chevron, arc, zigzag, drop, petal];
}

/** The two objects, and `show`, which fills them with what is out now and says whether anything is. */
export function makeTrailDraw() {
  const data = buffers();
  const place = new InstancedBufferAttribute(data.place, 4).setUsage(DynamicDrawUsage);
  const paint = new InstancedBufferAttribute(data.paint, 4).setUsage(DynamicDrawUsage);
  const form = new InstancedBufferAttribute(data.form, 4).setUsage(DynamicDrawUsage);
  const given = (a: InstancedBufferAttribute) => instancedDynamicBufferAttribute(a, "vec4") as unknown as Node<"vec4">;
  const at = given(place);
  const tint = given(paint);
  const how = given(form);
  const colour = varying(tint.xyz);
  const shows = varying(tint.w);
  const shape = varying(how.z);
  const filled = varying(how.w);
  const p = uv().sub(0.5).mul(2);
  const all = shapes(p.x, p.y);
  let d: F = all[0]!;
  for (let i = 1; i < all.length; i++) d = select(shape.greaterThan(i - 0.5), all[i]!, d);
  const edge = fwidth(d).max(0.002);
  const inside = (v: F) => smoothstep(edge.negate(), edge, v.negate());
  const solid = inside(d);
  const line = inside(abs(d.add(0.14)).sub(0.14));
  const soft = d.negate().div(0.8).clamp(0, 1).pow(1.6).mul(0.85);
  const cut = select(filled.greaterThan(1.5), soft, select(filled.greaterThan(0.5), line, solid));
  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false });
  material.positionNode = at.xyz;
  material.rotationNode = at.w;
  material.scaleNode = how.xy;
  material.colorNode = colour;
  material.opacityNode = cut.mul(shows).mul(step(max(abs(p.x), abs(p.y)), 1));
  material.fog = false;
  const sprite = new Sprite(material);
  sprite.count = 0;
  sprite.visible = false;
  sprite.frustumCulled = false;
  sprite.renderOrder = 6;

  // The ribbons: every strip's triangles are there from the start, and only as many as are out are drawn.
  const strips = ribbonBuffers();
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(strips.position, 3).setUsage(DynamicDrawUsage);
  const ink = new BufferAttribute(strips.paint, 4).setUsage(DynamicDrawUsage);
  geometry.setAttribute("position", position);
  geometry.setAttribute("paint", ink);
  geometry.setIndex(new BufferAttribute(ribbonIndex(), 1));
  geometry.setDrawRange(0, 0);
  const cloth = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  const dye = attribute("paint", "vec4");
  cloth.colorNode = dye.xyz;
  cloth.opacityNode = dye.w;
  cloth.fog = false;
  const mesh = new Mesh(geometry, cloth);
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  /** `fold` shrinks everything away as the room is left. */
  const show = (traces: readonly Trace[], time: number, eye: Eye, fold: number): boolean => {
    if (!traces.length || fold <= 0.01) {
      sprite.visible = mesh.visible = false;
      return false;
    }
    const n = fill(traces, time, eye, fold, data);
    sprite.count = n;
    sprite.visible = n > 0;
    if (n) place.needsUpdate = paint.needsUpdate = form.needsUpdate = true;
    const out = traces.some((t) => isRibbon(t.trail)) ? ribbons(traces, time, eye, fold, strips) : 0;
    geometry.setDrawRange(0, out * SEGMENTS * 6);
    mesh.visible = out > 0;
    if (out) position.needsUpdate = ink.needsUpdate = true;
    return n > 0 || out > 0;
  };
  const dispose = () => { material.dispose(); cloth.dispose(); geometry.dispose(); };
  return { sprite, mesh, show, dispose };
}
