// Follow (plan/51-personality.md): whoever is within about three bodies, people and those simulated, and a way to
// go where one of them goes. Followed, the person trails a little behind it until they move themselves.
import * as THREE from "three";
import { WORLD_TALK } from "@egg/schema/world";
import { clamp, ease } from "./config.ts";
import type { Ctx, Sim } from "./ctx.ts";
import { creatureName, face, refFor } from "./creatures.ts";
import { el } from "./parts.ts";
import { heldMove } from "./player.ts";

type Near = { key: string; name: string; look: string; seed: string; sim: Sim | null; distance: number };
/** How far behind the one followed, how often the list is read again, and how many it shows. */
const GAP = 9, EVERY = 0.3, MOST = 12;

export function init(ctx: Ctx): void {
  const me = ctx.me;
  const list = el("div", "list follow-list");
  const none = el("p", "empty", {}, "Nobody near");
  queueMicrotask(() => ctx.use.panel.slot("follow").append(list, none));

  let following: Near | null = null;
  let shown = "?", since = EVERY;
  const spot = new THREE.Vector3(), away = new THREE.Vector3(), want = new THREE.Vector3();

  const where = (one: Near, out: THREE.Vector3): THREE.Vector3 | null => {
    // Where it is, whether or not it is drawn just now: one that crosses in front of the view fades and is still there.
    if (one.sim) return one.sim.at(out);
    const at = ctx.use.net.drawnAt(one.key);
    return at ? out.copy(at) : null;
  };

  function near(): Near[] {
    const found: Near[] = [];
    const mine = ctx.use.net.id();
    for (const person of ctx.use.net.people().values()) {
      if (person.id === mine) continue;
      const one: Near = { key: person.id, name: person.name, look: refFor(person.look, person.name), seed: person.name, sim: null, distance: 0 };
      const at = where(one, spot);
      if (at) found.push({ ...one, distance: at.distanceTo(me.pos) });
    }
    for (const sim of ctx.use.sims.all()) {
      const one: Near = { key: `sim:${sim.id}`, name: creatureName(sim.ref), look: sim.ref, seed: sim.id, sim, distance: 0 };
      const at = where(one, spot);
      if (at) found.push({ ...one, distance: at.distanceTo(me.pos) });
    }
    return found
      .filter((one) => one.distance <= WORLD_TALK.followRadius || one.key === following?.key)
      .sort((a, b) => Number(b.key === following?.key) - Number(a.key === following?.key) || a.distance - b.distance)
      .slice(0, MOST);
  }

  /** Moves the person in place of free flight: a little behind the one followed, on the side they already are. */
  const drive = (dt: number): void => {
    const at = following && where(following, spot);
    const held = heldMove();
    if (!at || held.forward || held.right || held.up || ctx.use.fly.busy() || me.rooted) { stop(); return; }
    away.set(me.pos.x - at.x, 0, me.pos.z - at.z);
    const far = away.length();
    want.set(me.pos.x, at.y, me.pos.z);
    if (far > GAP) want.copy(at).addScaledVector(away, GAP / far);
    me.pos.lerp(want, ease(dt, 4));
    const l = me.limits;
    me.pos.set(clamp(me.pos.x, l.minX, l.maxX), clamp(me.pos.y, l.minY, l.maxY), clamp(me.pos.z, l.minZ, l.maxZ));
  };

  function stop(): void {
    if (me.driver === drive) me.driver = null;
    following = null;
    since = EVERY;
  }
  function follow(one: Near): void {
    if (following?.key === one.key) { stop(); return; }
    // On foot in a world someone built, the body moves the person.
    if (me.driver && me.driver !== drive) { ctx.toast("Step out first"); return; }
    ctx.use.fly.letGo();
    following = one;
    me.driver = drive;
    since = EVERY;
  }

  function draw(all: Near[]): void {
    none.hidden = all.length > 0;
    list.replaceChildren(...all.map((one) => {
      const on = one.key === following?.key;
      const button = el("button", "btn", { type: "button", "aria-pressed": String(on) }, on ? "Following" : "Follow");
      button.addEventListener("click", (e) => { follow(one); if (e.detail > 0) button.blur(); });
      const row = el("div", "row follow-row", {}, face(one.look, "span", one.seed), el("span", "row-title", {}, one.name));
      // Not a person: said so, once, beside the name.
      if (one.sim) row.append(el("span", "pill", {}, "Simulated"));
      row.append(button);
      if (on) row.dataset.active = "";
      return row;
    }));
  }

  ctx.frame((dt) => {
    // Something else took over moving the person: a body stepped into.
    if (following && me.driver !== drive) following = null;
    since += dt;
    if (since < EVERY) return;
    since = 0;
    const all = near();
    const key = `${following?.key ?? ""}|${all.map((one) => one.key).join(",")}`;
    if (key === shown) return;
    shown = key;
    draw(all);
  });
}
