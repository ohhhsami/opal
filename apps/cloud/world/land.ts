// The standing world: which cells are loaded, what is kept of them, and the pillars, topics and cards built from
// them. The world is sent by cell. The window of cells follows the person, and moves only when they near its edge.
import * as THREE from "three";
import type { CellRange, WorldPillar, WorldStream, WorldTag, WorldThing } from "@egg/schema/world";
import { WORLD } from "@egg/schema/world";
import { getStream } from "./api.ts";
import { createBranches } from "./branches.ts";
import { createCards, type Wall } from "./cards.ts";
import { CAMERA, VIEW, clamp } from "./config.ts";
import type { Ctx, Events, View } from "./ctx.ts";
import { createPillars } from "./pillars.ts";
import { within } from "./standing.ts";
import { createTopics } from "./tags.ts";
import { outwardOf } from "./wall.ts";

const CHECK_MS = 450;
/** The window moves when the person is this near its edge, in cells. */
const EDGE = 2;
/** Things are drawn this far past the window, and kept this far past it so that going back asks for nothing. */
const DRAWN = 1;
const KEPT = 8;
/** A place asked for ahead of the person is kept loaded this long, in seconds, if they never get there. */
const HOLD = 45;
const RETRY = 5;

const cellOf = (v: number): number => Math.floor(v / WORLD.cell);

export function init(ctx: Ctx): void {
  const kept = { pillars: new Map<string, WorldPillar>(), tags: new Map<string, WorldTag>(), things: new Map<string, WorldThing>() };
  let builtAt = "";
  // The cells round the person, and those round a place asked for ahead of them (a search result being flown to).
  let active: CellRange | null = null;
  let held: { cells: CellRange; cx: number; cz: number; until: number } | null = null;
  let stale = false;
  let flight: Promise<void> | null = null;
  let retryAt = 0;
  let checkedAt = 0;

  let drawn: Events["land"] = { pillars: [], tags: [], things: [] };
  let pillarOf = new Map<string, WorldPillar>();
  let openId: string | null = null;
  let openDrawn = false;
  let revealed: WorldThing | null = null;

  const near = (cx: number, cz: number, pad: number): boolean => within(active, cx, cz, pad) || (held !== null && within(held.cells, cx, cz, pad));
  const pillars = createPillars(ctx, (cx, cz) => near(cx, cz, WORLD.pillarPad));
  const topics = createTopics(ctx, (cx, cz) => near(cx, cz, 0), pickTopic);
  const cards = createCards(ctx, (cx, cz) => near(cx, cz, 0));
  const branches = createBranches(ctx);

  function round(x: number, z: number): CellRange {
    const range = ctx.narrow ? WORLD.rangeNarrow : WORLD.range;
    return { x0: cellOf(x) - range, x1: cellOf(x) + range, z0: cellOf(z) - range, z1: cellOf(z) + range };
  }

  function merge(stream: WorldStream): void {
    // The world was laid out again: nothing kept from before stands where it did.
    if (stream.builtAt !== builtAt) {
      for (const map of Object.values(kept)) map.clear();
      builtAt = stream.builtAt;
    }
    for (const p of stream.pillars) kept.pillars.set(p.id, p);
    for (const t of stream.tags) kept.tags.set(t.id, t);
    for (const t of stream.things) kept.things.set(`${t.id}:${t.tag}`, t);
  }

  function prune(): void {
    for (const [key, p] of kept.pillars) if (!near(p.cx, p.cz, Math.max(KEPT, WORLD.pillarPad + 1))) kept.pillars.delete(key);
    for (const [key, t] of kept.tags) if (!near(t.cx, t.cz, Math.max(KEPT, WORLD.tagPad + 1))) kept.tags.delete(key);
    for (const [key, t] of kept.things) if (!near(t.cx, t.cz, KEPT)) kept.things.delete(key);
  }

  /** A thing that waits to be searched for, as the card it is given while it is being read. */
  const lifted = (thing: WorldThing): WorldThing =>
    thing.tier !== "hidden" ? thing : { ...thing, tier: "standard", size: clamp(0.96 + Math.log1p(Math.max(0, thing.opens) * 4) / 4.8, 0.96, 1.26), rank: Number.MAX_SAFE_INTEGER - 1 };

  /** Stands the open topic's cards in their wall and runs the branches out to them. */
  function fan(): void {
    const tag = openId ? drawn.tags.find((t) => t.id === openId) : undefined;
    const at = tag ? topics.at(tag.id) : null;
    if (!tag || !at) {
      cards.show(null);
      branches.fan(null, []);
      return;
    }
    openDrawn = true;
    const things = drawn.things.filter((t) => t.tag === tag.id && t.tier !== "hidden");
    if (revealed?.tag === tag.id) {
      const id = revealed.id;
      if (things.some((t) => t.id === id)) revealed = null;
      else things.push(lifted(revealed));
    }
    cards.show({ tag, at, outward: outwardOf(tag, pillarOf.get(tag.pillar)), things });
    branches.fan(at, cards.leaves());
  }

  /** Builds the scene from what is kept. What already stands and has not changed is left standing. */
  function build(): void {
    prune();
    drawn = {
      pillars: [...kept.pillars.values()].filter((p) => near(p.cx, p.cz, WORLD.pillarPad)).sort((a, b) => b.importance - a.importance),
      // A topic with nothing to show is not drawn.
      tags: [...kept.tags.values()].filter((t) => t.shown > 0 && near(t.cx, t.cz, WORLD.tagPad)).sort((a, b) => b.things - a.things),
      things: [...kept.things.values()].filter((t) => near(t.cx, t.cz, DRAWN)).sort((a, b) => b.score - a.score),
    };
    pillarOf = new Map(drawn.pillars.map((p) => [p.id, p]));
    pillars.sync(drawn.pillars);
    topics.sync(drawn.tags, pillarOf);
    // The open topic was here and is gone: it was taken down, or left far behind.
    if (openId && openDrawn && !drawn.tags.some((t) => t.id === openId)) open(null);
    else fan();
    ctx.emit("land", drawn);
  }

  /** Asks for cells and builds from them. One asking at a time. */
  function refresh(nextActive: CellRange, nextHeld: typeof held): Promise<void> {
    const wasStale = stale;
    stale = false;
    // Only what is not already had is asked for, unless the world was laid out again.
    const ask: CellRange[] = [];
    if (wasStale || nextActive !== active) ask.push(nextActive);
    if (nextHeld && (wasStale || nextHeld !== held)) ask.push(nextHeld.cells);
    const run = (async (): Promise<void> => {
      try {
        const streams = await Promise.all(ask.map(getStream));
        const before = builtAt;
        active = nextActive;
        held = nextHeld;
        for (const stream of streams) merge(stream);
        // Laid out again since some of what is drawn was asked for: that part is gone, so ask for all of it once more.
        const all = ask.length === (nextHeld ? 2 : 1);
        if (streams.some((s) => s.builtAt !== builtAt) || (before !== "" && before !== builtAt && !all)) stale = true;
        build();
      } catch (e) {
        stale ||= wasStale;
        throw e;
      }
    })();
    flight = run;
    const done = (): void => { if (flight === run) flight = null; };
    run.then(done, done);
    return run;
  }

  /** Every 450 ms: has the person come near the edge of what is loaded, or has the world been laid out again? */
  function check(): void {
    if (flight || !ctx.meta || ctx.t < retryAt) return;
    const { x, z } = ctx.me.pos;
    const next = active && within(active, cellOf(x), cellOf(z), -EDGE) ? active : round(x, z);
    // The place asked for ahead is let go of once the person's own cells reach it, or they never came.
    const keep = held && (ctx.t > held.until || within(next, held.cx, held.cz, -1)) ? null : held;
    if (!stale && next === active) {
      if (keep !== held) { held = keep; build(); }
      return;
    }
    refresh(next, keep).catch((e: Error) => {
      retryAt = ctx.t + RETRY;
      ctx.toast(e.message);
    });
  }

  async function load(x: number, z: number): Promise<void> {
    while (flight) await flight.catch(() => undefined);
    const cx = cellOf(x);
    const cz = cellOf(z);
    if (!stale && active && near(cx, cz, -1)) return;
    const cells = round(x, z);
    // Round the person themself it becomes the window. Anywhere else it is kept beside the window until they arrive.
    if (!active || within(cells, cellOf(ctx.me.pos.x), cellOf(ctx.me.pos.z), -EDGE)) return refresh(cells, null);
    return refresh(active, { cells, cx, cz, until: ctx.t + HOLD });
  }

  function open(id: string | null): void {
    if (id === openId) return;
    openId = id;
    openDrawn = false;
    if (revealed && revealed.tag !== id) revealed = null;
    topics.setOpen(id);
    fan();
    ctx.emit("tag", { id });
  }

  function reveal(thing: WorldThing): void {
    revealed = thing;
    if (openId === thing.tag) fan();
  }

  /** A click on a topic opens it and stands back to see its wall whole, or closes it when it is the open one. */
  function pickTopic(tag: WorldTag): void {
    const wasOpen = openId === tag.id;
    ctx.use.fly?.letGo();
    if (wasOpen) { open(null); return; }
    open(tag.id);
    const at = topics.at(tag.id) ?? new THREE.Vector3(tag.x, tag.y, tag.z);
    const wall = cards.bounds();
    const view = wallView(wall ?? { centre: at, width: 24, height: 16, outward: outwardOf(tag, pillarOf.get(tag.pillar)) }, ctx.camera.aspect || 16 / 10);
    void ctx.use.fly?.to(view, 900);
    // Its cards were not here yet: once they are, and the person is still where they were taken, the view fits them.
    refit = wall ? null : { tag: tag.id, view, until: ctx.t + 8 };
    load(view.x, view.z).catch(() => undefined);
  }

  let refit: { tag: string; view: View; until: number } | null = null;
  function fitLate(): void {
    if (!refit || ctx.use.fly?.busy()) return;
    const wall = cards.bounds();
    if (openId !== refit.tag || ctx.t > refit.until || Math.hypot(ctx.me.pos.x - refit.view.x, ctx.me.pos.z - refit.view.z) > 1) { refit = null; return; }
    if (!wall) return;
    refit = null;
    void ctx.use.fly?.to(wallView(wall, ctx.camera.aspect || 16 / 10), 700);
  }

  ctx.use.land = {
    tags: () => drawn.tags,
    pillars: () => drawn.pillars,
    tagAt: (id) => topics.at(id)?.clone() ?? null,
    openTag: () => openId,
    open,
    card: (thing) => cards.card(thing),
    load,
    reveal,
  };

  ctx.on("meta", (meta) => { if (builtAt && meta.builtAt !== builtAt) stale = true; });
  ctx.on("tell", (tell) => { if (tell.type === "moved" && tell.builtAt !== builtAt) stale = true; });
  ctx.on("read", ({ thing }) => { cards.reading(thing?.id ?? null); branches.hush(!!thing); });
  ctx.onEscape(() => {
    if (!openId) return false;
    open(null);
    return true;
  });

  ctx.frame((dt, t) => {
    const now = performance.now();
    if (now - checkedAt >= CHECK_MS) { checkedAt = now; check(); }
    pillars.frame(dt, t);
    topics.frame(dt, t);
    cards.frame(dt, t);
    fitLate();
  });
}

/** Of the view's height, how much the wall takes, and how far above the middle its own middle is: the person stands below it. */
const FIT = { tall: 0.5, wide: 0.78, lift: 0.3, pitch: 0.06 } as const;

/**
 * Where to stand to see a topic's wall whole: out in front of it, the wall a little above the middle of the view and
 * the person small below it, never close enough to fill the picture.
 */
export function wallView(wall: Wall, aspect: number): View {
  const tan = Math.tan(((CAMERA.fov / 2) * Math.PI) / 180);
  const away = Math.max(64, wall.height / (2 * FIT.tall * tan), wall.width / (2 * FIT.wide * tan * aspect));
  const radius = clamp(away * 0.55, 36, 48);
  const off = Math.atan(FIT.lift * tan);
  const o = wall.outward;
  // Looking a little up at the wall. A wall too low for that, with the person on the ground, is looked down at.
  let pitch: number = FIT.pitch;
  let eyeY = wall.centre.y - away * Math.tan(pitch + off);
  for (let i = 0; i < 3 && eyeY + Math.sin(pitch) * radius - VIEW.lookHeight < CAMERA.minY; i += 1) {
    eyeY = CAMERA.minY + VIEW.lookHeight - Math.sin(pitch) * radius;
    pitch = clamp(Math.atan((wall.centre.y - eyeY) / away) - off, CAMERA.pitchMin, CAMERA.pitchMax);
  }
  const eye = new THREE.Vector3(wall.centre.x + o.x * away, eyeY, wall.centre.z + o.z * away);
  const yaw = Math.atan2(o.x, o.z);
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  // The view circles a point over the person's head (player.ts): stand so that point is on the way to the wall.
  return {
    x: eye.x - sy * cp * radius, y: clamp(eye.y + sp * radius - VIEW.lookHeight, CAMERA.minY, CAMERA.maxY), z: eye.z - cy * cp * radius,
    yaw, pitch, radius,
  };
}
