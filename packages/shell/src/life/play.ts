// What one at a loose end in the pen does next: mostly the game of the moment, now and then a bounce on the pad,
// another game or a wander, and a nap when it is tired and one more may lie down.
import { GAMES, RUN, WALK } from "./body.ts";
import type { Body } from "./body.ts";
import type { Life } from "./life.ts";
import { mayNap } from "./naps.ts";
import { BODY } from "./steer.ts";
import { soar } from "./wing.ts";

export function choose(life: Life, b: Body): void {
  if (b.flies) return soar(life, b);
  const all = [...life.bodies.values()];
  // Those on the wing have games of their own, up in the air.
  const free = all.filter((o) => o !== b && o.mode === "wander" && !o.egg && !o.flies);
  const r = life.rand();
  if (b.tired > b.naps && mayNap(all, life.areas)) {
    b.mode = "nap";
    b.until = life.t + 26 + life.rand() * 22;
    b.since = life.t;
    b.speed = WALK;
    b.there = false;
    return;
  }
  const kickers = all.filter((o) => o.mode === "kick").length;
  const ballFree = !life.catching.game && !life.ball.held;
  // Mostly the game of the moment. Now and then something else, or nothing much.
  const mood = r < 0.72 ? life.playing : r < 0.8 ? "bounce" : r < 0.87 ? GAMES[Math.floor(life.rand() * GAMES.length)]! : "roam";
  if (mood === "catch" && free.length && ballFree && !kickers) return life.catching.start(b, free);
  if (mood === "tag" && free.length) {
    const o = free[Math.floor(life.rand() * free.length)]!;
    const until = life.t + 12 + life.rand() * 10;
    Object.assign(b, { mode: "chase", other: o.id, until, speed: RUN * 1.06, next: life.t + 0.4, there: false, face: null });
    Object.assign(o, { mode: "flee", other: b.id, until, speed: RUN, next: 0, there: false, face: null });
    return;
  }
  if (mood === "football" && ballFree && kickers < 3) {
    Object.assign(b, { mode: "kick", speed: RUN, until: life.t + 10 + life.rand() * 10, next: 0, there: false, face: null });
    return;
  }
  if (mood === "train" && free.length && !all.some((o) => o.mode === "lead")) {
    const until = life.t + 16 + life.rand() * 12;
    Object.assign(b, { mode: "lead", speed: RUN * 0.72, until, there: true, face: null, other: null });
    let ahead = b;
    for (const o of [...free].sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z)).slice(0, 4)) {
      Object.assign(o, { mode: "follow", other: ahead.id, speed: RUN, there: false, face: null });
      ahead = o;
    }
    return;
  }
  if (mood === "bounce" && !all.some((o) => o.mode === "bounce")) {
    Object.assign(b, { mode: "bounce", tx: life.areas.pad.x, tz: life.areas.pad.z, speed: RUN, until: life.t + 5 + life.rand() * 4, there: false, face: 0 });
    return;
  }
  // Somewhere nobody else is standing or heading.
  let p = life.spot(0.25);
  for (let tries = 0; tries < 6 && all.some((o) => o !== b && (Math.hypot(o.x - p.x, o.z - p.z) < BODY * 3 || Math.hypot(o.tx - p.x, o.tz - p.z) < BODY * 3)); tries++) p = life.spot(0.25);
  b.tx = p.x;
  b.tz = p.z;
  b.speed = life.rand() < 0.55 ? RUN * 0.8 : WALK;
  b.there = false;
  b.next = life.t + 0.7 + life.rand() * 2.4;
  // Standing about, it mostly looks out at you.
  b.face = life.rand() < 0.7 ? (life.rand() - 0.5) * 0.9 : null;
}
