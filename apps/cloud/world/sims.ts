// Those about in the world who are not people (plan/51-personality.md). Whoever draws one offers it here. A click
// on one stops it, and whoever it was with, and turns it to the person; what the person then says in its chat goes
// to it and nowhere else. Inside Opal the owner's own model answers as that creature. On the web nobody does: it
// shows a face. Each line is told to the page (`simLine`), for the thread in the dock (chat.ts). What was said with
// one is kept while the page is open, so going back to it carries on.
import * as THREE from "three";
import { WORLD_TALK, tidy } from "@egg/schema/world";
import { askNpc, inEgg, type NpcTurn } from "./api.ts";
import { OVERHEAD, accent, clamp, hash } from "./config.ts";
import type { Bubble, Ctx, Pickable, Sim } from "./ctx.ts";
import type { IconName } from "./icon-paths.ts";
import { creatureName } from "./creatures.ts";
import { overheadScale, placeAbove } from "./overhead.ts";

/** What one shows when it has no words: on being spoken to, and for an answer where there is no model. */
const FACES: IconName[] = ["smile", "think", "eyes", "wow", "laugh", "idea", "unsure", "love"];
/** How many lines go with each one said, and how many figures' talks are kept for the visit. */
const KEPT = 8, TALKS = 24;

export function init(ctx: Ctx): void {
  const all = new Map<Sim, Pickable>();
  let now: Sim | null = null;
  let bubble: Bubble | null = null;
  let turns: NpcTurn[] = [];
  const talks = new Map<string, NpcTurn[]>();
  const keep = (sim: Sim, next: NpcTurn[]): void => {
    talks.delete(sim.id);
    talks.set(sim.id, next);
    if (talks.size > TALKS) talks.delete(talks.keys().next().value!);
    if (now === sim) turns = next;
  };
  let asked = 0, waiting = 0, quietSince = 0;
  const head = new THREE.Vector3(), at = new THREE.Vector3(), body = new THREE.Vector3();

  const show = (what: Parameters<Bubble["show"]>[0], seconds: number, bounce = false): void => {
    if (!now) return;
    bubble ??= ctx.use.bubbles.make(accent(now.id));
    bubble.show(what, seconds, { bounce });
  };
  const face = (sim: Sim, salt: string): IconName => FACES[hash(sim.id + salt) % FACES.length]!;

  function talk(sim: Sim | null): void {
    if (sim === now) return;
    now?.hold(null);
    bubble?.hide();
    // A bubble keeps the colour it was made with: the next one spoken to gets its own.
    if (sim) { bubble?.dispose(); bubble = null; }
    now = sim;
    turns = sim ? talks.get(sim.id) ?? [] : [];
    waiting = 0;
    quietSince = ctx.t;
    if (sim) {
      // The person's own point, not a copy: it keeps facing them as they move.
      sim.hold(ctx.me.pos);
      show({ icon: "smile" }, 1.6, true);
    }
    ctx.emit("sim", { sim });
  }

  function say(words: string): boolean {
    const sim = now;
    const text = tidy(words, WORLD_TALK.sayMax);
    if (!sim || !text) return false;
    quietSince = ctx.t;
    // Seen over the person's own head here only: these words do not go to the world.
    ctx.emit("tell", { type: "said", who: ctx.use.net.id(), text, full: true, until: Date.now() + WORLD_TALK.saySeconds * 1000 });
    ctx.emit("simLine", { sim, from: "you", text });
    if (!inEgg) {
      const icon = face(sim, text);
      show({ icon }, 2.4, true);
      ctx.emit("simLine", { sim, from: "it", icon });
      return true;
    }
    const n = (asked += 1);
    waiting = n;
    show({ dots: true }, 40);
    const before = turns;
    keep(sim, [...before, { who: "you" as const, text }].slice(-KEPT));
    void askNpc({ ref: sim.ref, name: creatureName(sim.ref), text, turns: before }).then(
      (reply) => {
        // Let go of meanwhile: the answer is still its, and is in the thread and what it remembers.
        keep(sim, [...(talks.get(sim.id) ?? []), { who: "it" as const, text: reply }].slice(-KEPT));
        ctx.emit("simLine", { sim, from: "it", text: reply });
        if (now !== sim || waiting !== n) return;
        waiting = 0;
        quietSince = ctx.t;
        show({ text: reply }, clamp(2.5 + reply.length * 0.06, 3.5, 11), true);
      },
      (e: Error) => {
        ctx.emit("simLine", { sim, from: "it" });
        ctx.toast(e.message);
        if (now !== sim || waiting !== n) return;
        waiting = 0;
        show({ icon: "unsure" }, 2.4);
      },
    );
    return true;
  }

  ctx.use.sims = {
    add(sim) {
      const pick: Pickable = { mesh: sim.mesh, priority: 1, shown: () => sim.shown(), pick: () => talk(sim) };
      all.set(sim, pick);
      ctx.pickables.add(pick);
      return () => {
        if (now === sim) talk(null);
        ctx.pickables.delete(pick);
        all.delete(sim);
      };
    },
    all: () => [...all.keys()],
    talking: () => now,
    talk,
    say,
    forget: (id) => { talks.delete(id); if (now?.id === id) turns = []; },
  };

  ctx.onEscape(() => { if (!now) return false; talk(null); return true; });

  ctx.frame((dt, t) => {
    if (now) {
      const where = now.at(body);
      const gone = !where || where.distanceTo(ctx.me.pos) > WORLD_TALK.simRadius;
      if (gone || (!waiting && t - quietSince > WORLD_TALK.simIdleSeconds)) talk(null);
      else {
        now.head(head);
        const scale = overheadScale(ctx, head, OVERHEAD.bubble.width);
        placeAbove(ctx, at, head, 0, OVERHEAD.gap * scale);
        bubble?.step(at, dt, t, 1, scale);
        return;
      }
    }
    // Let go of: what it was saying fades where it was.
    bubble?.step(at, dt, t, 1, overheadScale(ctx, at, OVERHEAD.bubble.width));
  });
}
