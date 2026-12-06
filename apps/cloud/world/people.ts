// The other people (plan/35-world.md): each a figure with a `#name` over it and a bubble when they speak, eased to
// where they were last said to be. And the bubble over the page's own person, which comes back from the world like any other.
import * as THREE from "three";
import { WORLD_TALK, reactionOf, type Person, type WorldTell } from "@egg/schema/world";
import { CAMERA, OVERHEAD, PERSON, STYLE, accent, clamp, ease } from "./config.ts";
import type { Billboard, Bubble, Ctx, Figure, Pickable } from "./ctx.ts";
import { refFor } from "./creatures.ts";
import { pillTexture } from "./draw.ts";
import { overheadScale, placeAbove } from "./overhead.ts";
import { drawn } from "./net.ts";

type Said = Extract<WorldTell, { type: "said" }>;
type One = { id: string; name: string; look: string; figure: Figure; label: Billboard; bubble: Bubble; base: THREE.Vector3; nameWidth: number; pos: THREE.Vector3; to: THREE.Vector3; pick?: Pickable };

/** A name is this tall in the world, whatever its length. */
const LABEL = { order: 9, height: 2.4 };
/** The page's own person is always the first accent. */
const MINE = STYLE.accents[0];

export function init(ctx: Ctx): void {
  const all = new Map<string, One>();
  /** What each person is saying, and when by this page's clock it ends: a figure made again takes its bubble up again. */
  const talking = new Map<string, { said: Said; ends: number }>();
  let mine: Bubble | null = null;

  const speak = (bubble: Bubble, said: Said, seconds: number): void => {
    const reaction = said.full ? reactionOf(said.text) : null;
    if (!said.full || !said.text) bubble.show({ dots: true }, seconds);
    else bubble.show(reaction ? { icon: reaction } : { text: said.text }, seconds, { bounce: true });
  };

  const remove = (id: string): void => {
    const one = all.get(id);
    if (!one) return;
    if (one.pick) ctx.pickables.delete(one.pick);
    one.figure.dispose();
    one.figure.group.parent?.remove(one.figure.group);
    ctx.drop(one.label);
    one.bubble.dispose();
    all.delete(id);
    drawn.delete(id);
  };

  const add = (person: Person, from?: THREE.Vector3): void => {
    const colour = accent(person.id, 3);
    // Each is the creature they chose, else the one their name gives them: the one the panel shows for them.
    const look = refFor(person.look, person.name);
    const figure: Figure & { place?: (at: THREE.Vector3, face?: number) => void } = ctx.use.figures.make(person.id, { scale: PERSON.other, look, far: true, standIn: person.name });
    // The dot is an account's. A guest's name is only what they typed.
    const pill = pillTexture(person.name, colour, person.guest ? {} : { mark: "dot" });
    const label = ctx.billboard(pill.texture, (LABEL.height * pill.width) / pill.height, LABEL.height, { opacity: 0, fog: false, depthTest: false, order: LABEL.order });
    const to = new THREE.Vector3(person.x, person.y, person.z);
    const one: One = { id: person.id, name: person.name, look, figure, label, nameWidth: label.scale.x, base: new THREE.Vector3(), bubble: ctx.use.bubbles.make(colour), pos: from ?? to.clone(), to };
    // Put there at once: appearing is not a flight.
    if (figure.place) figure.place(one.pos);
    else figure.group.position.copy(one.pos);
    ctx.layers.people.add(figure.group, label);
    // Clicking someone shows who they are and what they wear, to save or take (person.ts).
    one.pick = { mesh: figure.group, priority: 1, shown: () => figure.seen() > 0.5, pick: () => ctx.emit("person", { id: person.id }) };
    ctx.pickables.add(one.pick);
    all.set(person.id, one);
    drawn.set(person.id, one.pos);
    const now = talking.get(person.id);
    const left = now ? (now.ends - performance.now()) / 1000 : 0;
    if (now && left > 0) speak(one.bubble, now.said, left);
  };

  const put = (person: Person): void => {
    if (person.id === ctx.use.net.id()) return;
    const one = all.get(person.id);
    if (!one) return add(person);
    if (one.name !== person.name || one.look !== refFor(person.look, person.name)) {
      const from = one.pos.clone();
      remove(person.id);
      return add(person, from);
    }
    one.to.set(person.x, person.y, person.z);
  };

  ctx.on("tell", (told) => {
    if (told.type === "person") put(told.person);
    else if (told.type === "gone") { remove(told.id); talking.delete(told.id); }
    else if (told.type === "people") {
      const here = new Set(told.people.map((p) => p.id));
      for (const id of [...all.keys()]) if (!here.has(id)) { remove(id); talking.delete(id); }
      for (const person of told.people) put(person);
    } else if (told.type === "said") {
      // The world's clock and this computer's may differ: a bubble never outlasts what the world allows.
      const seconds = clamp((told.until - Date.now()) / 1000, 0.5, WORLD_TALK.saySeconds);
      if (told.who === ctx.use.net.id()) {
        mine ??= ctx.use.bubbles.make(MINE);
        speak(mine, told, seconds);
        return;
      }
      talking.set(told.who, { said: told, ends: performance.now() + seconds * 1000 });
      const one = all.get(told.who);
      if (one) speak(one.bubble, told, seconds);
    }
  });

  const myBase = new THREE.Vector3();
  ctx.use.shareBase = id => id === ctx.use.net.id() ? (ctx.me.firstPerson >= 0.55 ? null : myBase) : all.get(id)?.base ?? null;

  function aboveSpeech(base: THREE.Vector3, bubble: Bubble | null, dt: number, t: number, scale: number, opacity = 1): void {
    const height = bubble?.step(base, dt, t, opacity, scale) ?? 0;
    if (height) placeAbove(ctx, base, base, 0, height + OVERHEAD.gap * scale);
  }
  ctx.frame((dt, t) => {
    const k = ease(dt, PERSON.ease);
    for (const one of all.values()) {
      one.pos.lerp(one.to, k);
      one.figure.step(one.pos, dt, t, { maxSpeed: CAMERA.speed * 1.35, bob: PERSON.bob });
      // The name and the bubble ride with the figure as it is drawn, bob and all.
      const base = one.figure.crown(one.base);
      const scale = overheadScale(ctx, base, Math.max(one.nameWidth, OVERHEAD.bubble.width));
      one.label.scale.set(one.nameWidth * scale, LABEL.height * scale, 1);
      placeAbove(ctx, one.label.position, base, 0, (OVERHEAD.gap + LABEL.height / 2) * scale);
      one.label.material.opacity = ctx.fadeAt(ctx.camera.position.distanceTo(base)) * one.figure.seen();
      placeAbove(ctx, base, base, 0, (2 * OVERHEAD.gap + LABEL.height) * scale);
      aboveSpeech(base, one.bubble, dt, t, scale, one.figure.seen());
    }
    const scale = overheadScale(ctx, ctx.me.crown, OVERHEAD.bubble.width);
    placeAbove(ctx, myBase, ctx.me.crown, 0, OVERHEAD.gap * scale);
    aboveSpeech(myBase, mine, dt, t, scale, ctx.me.firstPerson >= 0.55 ? 0 : 1);
  });
}
