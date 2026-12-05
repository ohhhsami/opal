// Bubbles over heads. One each: it eases in with a small pop, takes the size of its words, hops while it lasts and
// fades. When a real message is replaced while it still shows, the old one floats up and away as a ghost.
import * as THREE from "three";
import { OVERHEAD, clamp, ease } from "./config.ts";
import type { Billboard, Bubble, Ctx } from "./ctx.ts";
import { placeAbove } from "./overhead.ts";
import { bubbleArt, type Room, type Said } from "./bubble-art.ts";

/** How one kind of bubble sits and moves. */
export type Look = {
  layer: keyof Ctx["layers"];
  /** Its size in the world at most, and at least when it is fitted to few words. */
  width: number; height: number; least: { width: number; height: number };
  /** How far above the feet. */
  lift: number;
  order: number;
  /** Its scale is the first plus the second times its opacity: it pops in. */
  pop: readonly [number, number];
  /** How high a hop is, and how many it makes over its life when it bounces. */
  hop: number; hops: () => number;
  ghosts: boolean;
  room: Room;
};

/** Over a real person. */
export const TALK: Look = {
  layer: "people", width: OVERHEAD.bubble.width, height: OVERHEAD.bubble.height, least: { width: 3.2, height: 2.5 }, lift: 0, order: 11,
  pop: [0.92, 0.08], hop: 0.18, hops: () => 2, ghosts: true, room: { width: 820, height: 620, lines: 8 },
};
/** Over someone who is not real: smaller, and it leaves no ghost. */
export const PRETEND: Look = {
  layer: "visitors", width: 11.2, height: 7.4, least: { width: 4.3, height: 3.4 }, lift: 12.6, order: 12,
  pop: [0.9, 0.12], hop: 1.2, hops: () => 2 + Math.floor(Math.random() * 2), ghosts: false, room: { width: 560, height: 360 },
};

/** A bubble as its own parts use it: the colour may change with what is shown, and it says whether it is still up. */
export type OwnBubble = Omit<Bubble, "show"> & {
  show(what: Said, seconds: number, opts?: { bounce?: boolean; accent?: string }): void;
  showing(): boolean;
};

type Ghost = { mesh: Billboard; opacity: number; life: number; age: number; drift: THREE.Vector3; scale: THREE.Vector3 };
const GHOST = { order: 10.5, grow: 0.18, fade: 0.95, leastOpacity: 0.55 };
const ghosts: Ghost[] = [];

/** Lets go of a bubble's old picture: it starts a little above where the bubble was and drifts up, growing and fading. */
function ghost(ctx: Ctx, from: Billboard, texture: THREE.Texture, look: Look): void {
  const at = from.getWorldPosition(new THREE.Vector3());
  const scale = from.getWorldScale(new THREE.Vector3());
  const mesh = ctx.billboard(texture, scale.x, scale.y, { opacity: from.material.opacity, fog: false, depthTest: false, order: GHOST.order });
  const aside = (Math.random() - 0.5) * Math.max(0.8, look.width * 0.08);
  const deep = (Math.random() - 0.5) * Math.max(0.22, look.width * 0.024);
  mesh.position.set(at.x + aside, at.y + Math.max(1.1, look.height * 0.16), at.z + deep);
  ctx.layers.effects.add(mesh);
  ghosts.push({
    mesh, scale, age: 0,
    opacity: Math.max(from.material.opacity, GHOST.leastOpacity),
    life: 1.55 + Math.random() * 0.35,
    drift: new THREE.Vector3(aside * 0.34, 3 + Math.random() * 0.9, deep * 0.36),
  });
}

function stepGhosts(ctx: Ctx, dt: number): void {
  for (let i = ghosts.length - 1; i >= 0; i -= 1) {
    const g = ghosts[i]!;
    g.age += dt;
    const life = clamp(g.age / g.life, 0, 1);
    g.mesh.position.addScaledVector(g.drift, dt);
    g.mesh.scale.copy(g.scale).multiplyScalar(1 + life * GHOST.grow);
    g.mesh.material.opacity = g.opacity * (1 - life) ** GHOST.fade;
    if (life < 1) continue;
    ctx.drop(g.mesh);
    ghosts.splice(i, 1);
  }
}

export function makeBubble(ctx: Ctx, accent: string, look: Look = TALK, lift: number = look.lift): OwnBubble {
  let mesh: Billboard | null = null;
  let key = "";
  // A message someone can read, as against the three dots of someone too far.
  let real = false;
  let opacity = 0, want = 0, seconds = 0, age = 0, hops = 0;
  let width = look.width, height = look.height, toWidth = width, toHeight = height;

  const free = (): void => {
    if (mesh) ctx.drop(mesh);
    mesh = null;
    key = "";
    opacity = want = 0;
    width = toWidth = look.width;
    height = toHeight = look.height;
  };

  return {
    show(what, time, opts = {}) {
      const colour = opts.accent ?? accent;
      const next = [what.thought ? "thought" : what.dots ? "dots" : "speech", what.icon ?? "", what.text ?? "", what.label ?? "", colour].join("\n");
      const up = !!mesh && opacity > 0.01;
      // The same words again are a new message all the same: the old one drifts off.
      if (next !== key || (look.ghosts && real && up)) {
        const art = bubbleArt(what, colour, look.room);
        toWidth = art.fitted ? clamp((look.width * art.width) / look.room.width, look.least.width, look.width) : look.width;
        toHeight = art.fitted ? clamp((look.height * art.height) / look.room.height, look.least.height, look.height) : look.height;
        if (!art.fitted) {
          toWidth = look === TALK ? OVERHEAD.iconWidth : look.height * art.width / art.height;
          toHeight = toWidth * art.height / art.width;
        }
        if (!mesh) {
          width = toWidth;
          height = toHeight;
          mesh = ctx.billboard(art.texture, width, height, { opacity: 0, fog: false, depthTest: false, order: look.order });
          mesh.visible = false;
          ctx.layers[look.layer].add(mesh);
        } else {
          const old = mesh.material.map;
          mesh.material.map = art.texture;
          mesh.material.needsUpdate = true;
          if (old && look.ghosts && real && up) ghost(ctx, mesh, old, look);
          else old?.dispose();
        }
        key = next;
        real = !what.dots;
      }
      want = 1;
      seconds = time;
      age = 0;
      hops = opts.bounce ? look.hops() : 0;
    },
    hide() { want = 0; },
    showing: () => want > 0 || opacity > 0.02,
    step(at, dt, _t, owner = 1, scale = 1) {
      if (!mesh) return 0;
      width += (toWidth - width) * ease(dt, 12);
      height += (toHeight - height) * ease(dt, 12);
      opacity += (want - opacity) * ease(dt, 10);
      if (Math.abs(opacity - want) < 0.004) opacity = want;
      if (want > 0) {
        age += dt;
        if (age >= seconds) want = 0;
      } else if (opacity === 0) {
        // Gone: its picture is given back until there is something to say again.
        free();
        return 0;
      }
      const hop = hops && seconds > 0 ? Math.abs(Math.sin((age / seconds) * Math.PI * hops)) * look.hop : 0;
      const pulse = look.pop[0] + opacity * look.pop[1];
      mesh.visible = opacity > 0.01 && owner > 0.01;
      mesh.scale.set(width * pulse * scale, height * pulse * scale, 1);
      if (look === TALK) placeAbove(ctx, mesh.position, at, 0, hop * scale + mesh.scale.y / 2);
      else mesh.position.set(at.x, at.y + lift + hop, at.z);
      mesh.material.opacity = opacity * owner;
      return mesh.visible ? hop * scale + mesh.scale.y : 0;
    },
    dispose: free,
  };
}

export function init(ctx: Ctx): void {
  ctx.use.bubbles = { make: (accent) => makeBubble(ctx, accent) };
  ctx.frame((dt) => stepGhosts(ctx, dt));
}
