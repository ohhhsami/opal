// The cards of the open topic. A thing is not drawn until its topic is opened: then its card drops into its place
// in the wall, and when the topic closes it folds away and is let go of. A card is a rounded white slab that faces
// whoever looks: its picture and title on the front, a soft shadow in its own colour behind. Far off it is a soft dot.
import * as THREE from "three";
import type { WorldTag, WorldThing } from "@egg/schema/world";
import type { Leaf } from "./branches.ts";
import { CARD_CORNER, CARD_WIDTH, cardPixels, cardTexture, shadeTexture, type Tier } from "./card-texture.ts";
import { FAR, accents, clamp, ease, easeInOutCubic, hash, lerp } from "./config.ts";
import type { Billboard, Ctx } from "./ctx.ts";
import { dotTexture } from "./draw.ts";
import { rounded } from "./egg.ts";
import { mats } from "./stuff.ts";
import { layWall } from "./wall.ts";

type Card = {
  thing: WorldThing; key: string; sig: string; tier: Tier;
  group: THREE.Group; turned: THREE.Group; face: Billboard; body: THREE.Mesh; shade: Billboard; dot: Billboard;
  width: number; height: number; elevation: number;
  home: THREE.Vector3; place: THREE.Vector3;
  wanted: boolean; progress: number; rate: number;
};

export type Opened = { tag: WorldTag; at: THREE.Vector3; outward: THREE.Vector3; things: WorldThing[] };
export type Drawn = { at: THREE.Vector3; width: number; height: number; normal: THREE.Vector3; thing: WorldThing };
export type Cards = {
  /** The open topic and the things to stand in its wall, or with null none. Cards already out stay as they are. */
  show(open: Opened | null): void;
  frame(dt: number, t: number): void;
  card(thing: string): Drawn | null;
  /** The thing being read, or null: the other cards dim. */
  reading(thing: string | null): void;
  /** What the open topic's branches reach to. */
  leaves(): Leaf[];
  /** The middle of the wall that stands and its size, across and up. Null when nothing stands. */
  bounds(): Wall | null;
};
export type Wall = { centre: THREE.Vector3; width: number; height: number; outward: THREE.Vector3 };

const OPACITY: Record<Tier, [number, number]> = { hero: [0.6, 1], standard: [0.5, 1], hint: [0.4, 0.96], hidden: [0.4, 0.96] };
/** How thick a card's slab is. */
const DEPTH = 0.5;
const keyOf = (thing: WorldThing): string => `${thing.id}:${thing.tag}`;

const dots = new Map<string, THREE.CanvasTexture>();
function dot(colour: string): THREE.CanvasTexture {
  let texture = dots.get(colour);
  if (!texture) dots.set(colour, (texture = dotTexture(colour)));
  return texture;
}

export function createCards(ctx: Ctx, active: (cx: number, cz: number) => boolean): Cards {
  const all = new Map<string, Card>();
  let outward = new THREE.Vector3(0, 0, 1);
  let read: string | null = null;
  let lastRead: string | null = null;
  let dimmed = 0;

  function build(thing: WorldThing, sig: string): Card {
    const c = accents(thing.id);
    const tier = thing.tier;
    const colour = tier === "hero" ? c.primary : tier === "standard" ? c.secondary : c.tertiary;
    const width = 8.6 + thing.size * 4.8 + (tier === "hero" ? 1.6 : 0);
    const height = width * (cardPixels(tier) / CARD_WIDTH);
    const elevation = height * 0.62;
    const home = new THREE.Vector3(thing.x, thing.y, thing.z);
    const group = new THREE.Group();
    group.position.copy(home);
    group.visible = false;

    // Everything of the card but its far dot turns to the view as one.
    const turned = ctx.facing(new THREE.Group());
    turned.position.y = elevation;
    const plane = (texture: THREE.Texture, w: number, h: number, opacity: number, order: number): Billboard => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity, fog: true, depthWrite: false })) as Billboard;
      mesh.scale.set(w, h, 1);
      mesh.renderOrder = order;
      return mesh;
    };
    const corner = (CARD_CORNER / CARD_WIDTH) * width;
    const body = new THREE.Mesh(rounded(width, height, corner, DEPTH, 0.09), mats.body);
    body.castShadow = true;
    const face = plane(cardTexture(thing, tier, colour), width, height, 0.98, 10);
    const lighting = ctx.displays.attach(face, 1, 1, () => read === thing.id);
    face.material.addEventListener("dispose", lighting.remove);
    face.position.z = DEPTH / 2 + 0.12;
    // The shadow hangs a little below and behind, wider than the card.
    const shade = plane(shadeTexture(colour), width * 1.5, height * 1.5, 0.9, 9);
    shade.material.userData.shared = true;
    shade.position.set(0, -height * 0.06, -DEPTH);
    turned.add(shade, body, face);
    const size = Math.max(3.8, width * 0.42);
    const far = ctx.billboard(dot(c.primary), size, size, { opacity: 0.16, order: 8 });
    far.material.userData.shared = true;
    far.position.y = elevation * 0.78;
    group.add(turned, far);
    ctx.layers.things.add(group);

    const card: Card = { thing, key: keyOf(thing), sig, tier, group, turned, face, body, shade, dot: far, width, height, elevation, home, place: home.clone(), wanted: false, progress: 0, rate: 10 + (hash(keyOf(thing)) % 4) };
    ctx.pickables.add({
      mesh: face,
      shown: () => card.wanted && group.visible && turned.visible && card.progress > 0.22 && face.material.opacity > 0.12,
      pick: () => void ctx.use.fly?.read(card.thing),
    });
    return card;
  }

  return {
    show(open) {
      for (const card of all.values()) card.wanted = false;
      if (open) {
        outward = open.outward.clone();
        const things = [...open.things].sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
        const standing: Card[] = [];
        for (const thing of things) {
          const key = keyOf(thing);
          const sig = [thing.tier, thing.size, thing.title, thing.thumb, thing.kind, thing.together, thing.x, thing.y, thing.z].join("|");
          let card = all.get(key);
          if (card && card.sig !== sig) {
            // The same thing, changed: a new card takes the old one's place without dropping in again.
            const progress = card.progress;
            ctx.drop(card.group);
            card = build(thing, sig);
            card.progress = progress;
            all.set(key, card);
          }
          if (!card) all.set(key, (card = build(thing, sig)));
          card.thing = thing;
          card.wanted = true;
          card.group.visible = true;
          standing.push(card);
        }
        const places = layWall(standing.map((card) => ({ key: card.key, width: card.width, height: card.height })), open.at, outward);
        for (const card of standing) card.place.copy(places.get(card.key) ?? card.home);
      }
      // A card that is no longer out goes back to where the world put it, and fades there.
      for (const card of all.values()) if (!card.wanted) card.place.copy(card.home);
    },

    // The settled place, known as soon as the wall is laid out. A wall faces away from its pillar.
    card(thing) {
      for (const card of all.values()) {
        if (!card.wanted || card.thing.id !== thing) continue;
        return { at: card.place.clone().setY(card.place.y + card.elevation), width: card.width, height: card.height, normal: outward.clone(), thing: card.thing };
      }
      return null;
    },

    reading(thing) {
      read = thing;
      if (thing) lastRead = thing;
    },

    leaves: () => [...all.values()].filter((card) => card.wanted).map((card) => ({ base: card.place, elevation: card.elevation })),

    bounds() {
      const right = new THREE.Vector3(-outward.z, 0, outward.x);
      let left = Infinity, far = -Infinity, low = Infinity, high = -Infinity;
      const middle = new THREE.Vector3();
      let count = 0;
      for (const card of all.values()) {
        if (!card.wanted) continue;
        const along = card.place.dot(right), up = card.place.y + card.elevation;
        left = Math.min(left, along - card.width / 2);
        far = Math.max(far, along + card.width / 2);
        low = Math.min(low, up - card.height / 2);
        high = Math.max(high, up + card.height / 2);
        middle.add(card.place);
        count += 1;
      }
      if (count === 0) return null;
      middle.divideScalar(count);
      // Level with the wall's own middle across and up, at the depth its cards stand at on average.
      const centre = middle.addScaledVector(right, (left + far) / 2 - middle.dot(right)).setY((low + high) / 2);
      return { centre, width: far - left, height: high - low, outward: outward.clone() };
    },

    frame(dt) {
      const eye = ctx.camera.position;
      // While one card is read the others step back, and come back when it is let go of.
      const anyRead = read !== null && [...all.values()].some((card) => card.wanted && card.thing.id === read);
      dimmed += ((anyRead ? 1 : 0) - dimmed) * ease(dt, 7.5);
      for (const card of all.values()) {
        card.progress += ((card.wanted ? 1 : 0) - card.progress) * ease(dt, card.rate);
        if (!card.wanted && card.progress <= 0.01) {
          ctx.drop(card.group);
          all.delete(card.key);
          continue;
        }
        const reveal = easeInOutCubic(clamp(card.progress, 0, 1));
        const distance = card.place.distanceTo(eye);
        const here = active(card.thing.cx, card.thing.cz);
        const fade = ctx.fadeAt(distance);
        const [least, most] = OPACITY[card.tier];
        const focus = dimmed > 0.01 && card.thing.id === lastRead;
        // The others step back a little; the frost over the rest of the screen does the rest. Further, and a slab
        // with its picture gone reads as a grey board.
        const back = focus ? 1 : 1 - dimmed * 0.35;

        // A card settles downward into its place as it appears, growing from small.
        card.group.position.copy(card.place);
        card.group.position.y += (1 - reveal) * 1.6;
        card.turned.scale.setScalar(Math.max(0.001, 0.6 + reveal * 0.4));
        card.face.renderOrder = focus ? 14 : 10;
        card.dot.renderOrder = focus ? 12 : 8;
        // The slab is solid: a card that dims shows more of the white under its picture.
        const seen = lerp(least, most, fade) * (here ? 1 : 0.54) * reveal * back;
        card.face.material.opacity = seen;
        card.shade.material.opacity = 0.9 * reveal * back * fade;
        card.turned.visible = reveal > 0.06 && distance <= (here ? FAR.card : FAR.billboard * 0.62);
        card.body.visible = reveal > 0.5;
        card.dot.visible = reveal > 0.04 && (!card.turned.visible || !here);
        card.dot.material.opacity = (here ? 0.04 + (1 - fade) * 0.12 : 0.16 + fade * 0.18) * reveal * back;
      }
    },
  };
}
