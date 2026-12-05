// Build (plan/36-own-worlds.md), for whoever owns the world or is named to build it. A tool in hand places things
// with a click. A click picks; holding Q moves the picked thing, E sizes it, R turns it and T removes what is
// clicked, with 1, 2, 3 keeping a drag to x, z or y. Arrows nudge by a block, Delete removes, and there is copy,
// paste, duplicate, undo and redo. In Build the person flies; every change is saved two seconds after the last.
import { BLOCK, OWN_LIMITS, type Block, type Effect, type OwnScene, type Vec } from "@egg/schema/own-world";
import type { Ctx } from "../ctx.ts";
import { patchWorld, putScene, removeScene } from "./api.ts";
import { createBelt, createModeSwitch } from "./belt.ts";
import { createBuilder } from "./builder.ts";
import { add, addCopy, commit, effectsOn, onCommit, remove, roomFor } from "./edit.ts";
import { createGizmo, type Axis, type Mode as Held } from "./gizmo.ts";
import { createHistory } from "./history.ts";
import { createInspector } from "./inspector.ts";
import { boxOf, copyOf, find, frameOf, type Entity, type Kind, type Placed } from "./model.ts";
import { ownPanel } from "./panel.ts";
import { go } from "./worlds.ts";
import { createSaver } from "./save.ts";
import { pickAt, readScene, readWorld } from "./scene.ts";
import { gridBlock, inside, nudgeAxis, taken } from "./snap.ts";
import { mayBuild, pick, say, setMode, store, subscribe, type Mode } from "./store.ts";
import { TOOLS, createGhost, makeFor, placeFor, toolOf, type Place, type ToolId } from "./tools.ts";

/** A press that wanders further than this, in pixels, is a drag and not a click. */
const CLICK = 4;
/** A number key let go of this soon keeps its tool in hand; held longer, the tool is only for while it is held. */
const TAP_MS = 350;
const AXIS: Record<string, Axis> = { "1": "x", "2": "z", "3": "y" };
const editable = (target: unknown): boolean => target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !== null;

export function init(ctx: Ctx): void {
  if (!ctx.own) return;
  const saver = createSaver(ctx);
  const gizmo = createGizmo(ctx);
  const ghost = createGhost(ctx);
  const history = createHistory("");
  const building = (): boolean => store.mode === "build" && mayBuild() && store.scene !== null;

  let tool: ToolId | null = null;
  let heldTool: ToolId | null = null, heldAt = 0, placedWhileHeld = false;
  const presetOf: Record<ToolId, number> = { block: 0, shape: 0, spawn: 0, screen: 0, text: 0, zone: 0 };
  const held = new Set<string>();
  let place: Place | null = null;
  let press: { id: number; x: number; y: number } | null = null;
  let clipboard: { kind: Kind; entity: Entity; effects: Effect[] } | null = null;

  const inHand = (): ToolId | null => heldTool ?? tool;
  /** What a press on the belt keeps on with no key held. A held key wins over it. */
  let latched: Held = null;
  const holding = (): Held => (inHand() ? null : held.has("t") ? "remove" : held.has("r") ? "turn" : held.has("e") ? "size" : held.has("q") ? "move" : latched);
  const lock = (): Axis | null => { const h = holding(); return h && h !== "remove" ? AXIS[["1", "2", "3"].find((d) => held.has(d)) ?? ""] ?? null : null; };

  const toMode = (mode: Mode): void => {
    ctx.canvas.focus({ preventScroll: true });
    if (mode === store.mode) return;
    if (mode === "play") {
      inspector.finishEdit();
      tool = heldTool = null; latched = null; pick(null);
      void saver.flush().then(ok => { if (ok) setMode("play"); });
      return;
    }
    setMode(mode);
    ctx.canvas.focus({ preventScroll: true });
  };
  const fail = (e: unknown): void => ctx.toast((e as Error).message);
  const belt = createBelt(ctx, {
    tool: (id) => { tool = tool === id ? null : id; latched = null; show(); },
    preset: (index) => { const id = inHand(); if (id) presetOf[id] = index; show(); },
    hold: (mode) => { latched = latched === mode ? null : mode; tool = heldTool = null; show(); },
    undo: () => restore(history.undo()),
    redo: () => restore(history.redo()),
  });
  const modes = createModeSwitch(toMode);

  // Scenes: which one is being built, one more, its name, where visits start, and taking one away.
  const toScene = async (id: string): Promise<void> => {
    inspector.finishEdit();
    if (!await saver.flush()) return;
    pick(null);
    await readScene(id);
  };
  const moreScene = async (): Promise<void> => {
    const world = store.world, from = store.scene;
    if (!world || !from || world.scenes.length >= OWN_LIMITS.scenes) return;
    let n = world.scenes.length + 1;
    while (world.scenes.some((s) => s.id === `scene-${n}`)) n += 1;
    // A new scene starts with the floor and the first body of this one, and its sky.
    const fresh: OwnScene = { settings: { ...from.settings }, blocks: from.blocks.filter((b) => b.id === "floor").map(copyOf), shapes: [], screens: [], texts: [], spawns: from.spawns.slice(0, 1).map(copyOf), zones: [], effects: [], rules: [] };
    inspector.finishEdit();
    if (!await saver.flush()) return;
    await putScene(world.id, `scene-${n}`, { scene: fresh, base: 0, name: `Scene ${n}` });
    await readWorld();
    await toScene(`scene-${n}`);
  };
  const renameScene = async (name: string): Promise<void> => {
    const world = store.world, id = store.sceneId;
    if (!world || !store.scene) return;
    inspector.finishEdit();
    if (!await saver.flush()) return;
    const kept = await putScene(world.id, id, { scene: store.scene, name, base: store.version, existing: true });
    if (store.sceneId === id && kept.version >= store.version) { store.baseline = kept.scene; store.version = kept.version; }
    await readWorld();
  };
  const startHere = async (): Promise<void> => {
    const world = store.world;
    if (!world) return;
    store.world = (await patchWorld(world.id, { start: store.sceneId })).world;
    say("world");
  };
  const dropScene = async (): Promise<void> => {
    const world = store.world, id = store.sceneId;
    if (!world || world.scenes.length < 2 || world.start === id) return;
    saver.forget();
    pick(null);
    await removeScene(world.id, id);
    await readWorld();
    await readScene(store.world?.start ?? world.start);
  };

  const duplicate = (kind: Kind, entity: Entity, effects: Effect[]): void => {
    const scene = store.scene, world = store.world;
    if (!scene || !world) return;
    const frame = frameOf(kind, entity);
    if (!frame) { addCopy(kind, entity, [0, 0, 0]); inspector.render(); return; }
    const box = boxOf(world);
    const at = (entity as Placed).at;
    // Beside it, where there is room: each way across, then above.
    const ways: Vec[] = [[frame.size.x, 0, 0], [0, 0, frame.size.z], [-frame.size.x, 0, 0], [0, 0, -frame.size.z], [0, frame.size.y, 0]];
    const free = ways.find((by) => {
      const to: Vec = [at[0] + by[0], at[1] + by[1], at[2] + by[2]];
      const kept = inside(to, frame.size, box);
      const stays = kept[0] === to[0] && kept[2] === to[2] && to[1] + frame.size.y / 2 <= box.maxY;
      return stays && (kind !== "block" || !taken(to, (entity as Block).size, scene.blocks));
    });
    if (!free && kind === "block") { ctx.toast("No room"); return; }
    if (!addCopy(kind, entity, free ?? [BLOCK, 0, 0], effects)) ctx.toast("No room");
  };
  const copy = (): void => {
    const scene = store.scene, e = scene ? find(scene, store.picked) : null;
    if (scene && e && store.picked && store.picked.kind !== "rule") clipboard = { kind: store.picked.kind, entity: copyOf(e), effects: effectsOn(scene, e.id).map(copyOf) };
  };
  const again = (): void => {
    const scene = store.scene, e = scene ? find(scene, store.picked) : null;
    if (scene && e && store.picked && store.picked.kind !== "rule") duplicate(store.picked.kind, e, effectsOn(scene, e.id));
  };
  const inspector = createInspector(ctx, { copy: again });
  const back = ownPanel().back;
  back.addEventListener("click", async () => {
    back.disabled = true;
    try {
      inspector.finishEdit();
      if (await saver.flush()) go(ctx, null);
    } finally {
      back.disabled = false;
    }
  });
  const builder = createBuilder(ctx, {
    toScene: (id) => void toScene(id).catch(fail),
    addScene: () => void moreScene().catch(fail),
    renameScene: (name) => void renameScene(name).catch(fail),
    startHere: () => void startHere().catch(fail),
    removeScene: () => void dropScene().catch(fail),
    edited: inspector.edited,
    chose: inspector.chose,
  });

  const restore = (text: string | null): void => {
    if (text === null) return;
    store.scene = JSON.parse(text) as OwnScene;
    if (store.picked && !find(store.scene, store.picked)) store.picked = null;
    say("scene", "edit");
    saver.soon();
    inspector.render();
    builder.soon();
  };
  onCommit(() => {
    if (!store.scene) return;
    history.note(JSON.stringify(store.scene));
    saver.soon();
  });

  function show(): void {
    const can = mayBuild() && store.scene !== null;
    const on = building();
    if (can) modes.show(store.mode);
    belt.show(on, inHand(), inHand() ? presetOf[inHand()!] : 0, on ? holding() : null);
    ctx.canvas.style.cursor = on && inHand() ? "crosshair" : on && holding() === "remove" ? "not-allowed" : "";
    if (!on || !inHand()) { ghost.hide(); place = null; }
  }

  let first = true;
  subscribe((what, detail) => {
    if (what === "scene" && (detail === "read" || detail === "sync") && store.scene) {
      const text = JSON.stringify(store.scene);
      if (detail === "read") saver.forget();
      history.reset(text);
      if (store.picked && !find(store.scene, store.picked)) pick(null);
      // A world with nothing built yet opens ready to build.
      if (first && mayBuild()) {
        const s = store.scene;
        if (s.blocks.length <= 1 && s.shapes.length + s.screens.length + s.texts.length + s.zones.length === 0) setMode("build");
      }
      first = false;
      inspector.render();
      builder.scenes();
    }
    if (what === "world" && !mayBuild() && store.mode === "build") {
      saver.forget();
      pick(null);
      setMode("play");
      void readScene(store.world?.start ?? store.sceneId).catch(fail);
    }
    if (what === "picked" || what === "mode") inspector.render();
    if (what === "world" || what === "mode") builder.scenes();
    if (what === "picked" || what === "mode") builder.picked();
    else if (what === "scene") builder.soon();
    if (what !== "shared") show();
  });

  // Keys. Taken before the flying keys hear them, so Q and E move and size a picked thing instead of sinking and rising.
  const eat = (e: Event): void => { e.preventDefault(); e.stopImmediatePropagation(); };
  const nudge = (way: "left" | "right" | "up" | "down", upward: boolean): void => {
    const scene = store.scene, world = store.world, ref = store.picked;
    const e = scene ? find(scene, ref) : null;
    const frame = e && ref ? frameOf(ref.kind, e) : null;
    if (!scene || !world || !ref || !e || !frame) return;
    const by: Vec = upward && (way === "up" || way === "down") ? [0, way === "up" ? BLOCK : -BLOCK, 0] : nudgeAxis(way, ctx.me.yaw);
    const thing = e as Placed;
    const to: Vec = [thing.at[0] + by[0], thing.at[1] + by[1], thing.at[2] + by[2]];
    const box = boxOf(world);
    if (ref.kind === "block") {
      const b = e as Block;
      const on = gridBlock(to, b.size, box);
      // A block already off the grid upward (a floor under 0) keeps its height unless it is nudged up or down.
      if (by[1] === 0) on[1] = b.at[1];
      if (taken(on, b.size, scene.blocks, b.id)) return;
      thing.at = on;
    } else thing.at = inside(to, frame.size, box);
    commit();
  };
  addEventListener("keydown", (e) => {
    if (!building() || editable(e.target)) return;
    const key = e.key.toLowerCase();
    if (e.metaKey || e.ctrlKey) {
      if (key === "z") { eat(e); restore(e.shiftKey ? history.redo() : history.undo()); }
      else if (key === "y") { eat(e); restore(history.redo()); }
      else if (key === "c" && store.picked) { eat(e); copy(); }
      else if (key === "v" && clipboard) { eat(e); duplicate(clipboard.kind, clipboard.entity, clipboard.effects); }
      else if (key === "d" && store.picked) { eat(e); again(); }
      return;
    }
    if (e.altKey) return;
    const digit = /^(?:Digit|Numpad)([1-6])$/.exec(e.code)?.[1] ?? (/^[1-6]$/.test(e.key) ? e.key : null);
    if (digit) {
      eat(e);
      if (e.repeat) return;
      if (held.has("q") || held.has("e") || held.has("r")) { if (AXIS[digit]) held.add(digit); }
      else { heldTool = TOOLS[Number(digit) - 1]!.id; heldAt = performance.now(); placedWhileHeld = false; }
      show();
      return;
    }
    if (key === "t" || key === "r" || ((key === "q" || key === "e") && store.picked)) { eat(e); held.add(key); show(); return; }
    if (!store.picked) return;
    if (key === "delete" || key === "backspace") { eat(e); remove(store.picked); }
    else if (key.startsWith("arrow")) { eat(e); nudge(key.slice(5) as "left" | "right" | "up" | "down", e.shiftKey); }
  }, { capture: true });
  const endDrag = (): void => { if (gizmo.dragging() && gizmo.end()) commit(); };
  addEventListener("keyup", (e) => {
    const key = e.key.toLowerCase();
    const digit = /^(?:Digit|Numpad)([1-6])$/.exec(e.code)?.[1] ?? (/^[1-6]$/.test(e.key) ? e.key : null);
    if (digit) {
      held.delete(digit);
      if (heldTool === TOOLS[Number(digit) - 1]?.id) {
        // A tap keeps the tool in hand, or puts it down if it was. A hold was only for while it was held.
        if (!placedWhileHeld && performance.now() - heldAt < TAP_MS) tool = tool === heldTool ? null : heldTool;
        heldTool = null;
      }
    } else if (held.delete(key)) endDrag();
    if (building()) show();
  }, { capture: true });
  addEventListener("blur", () => { held.clear(); heldTool = null; endDrag(); show(); });
  ctx.onEscape(() => {
    if (!building()) return false;
    if (inHand() || latched) { tool = heldTool = null; latched = null; show(); return true; }
    if (store.picked) { pick(null); return true; }
    return false;
  });

  // The pointer. These hear a press before the view does, so a drag on a handle does not also turn the view.
  const canvas = ctx.canvas;
  const hover = (e: PointerEvent): void => {
    const id = inHand(), scene = store.scene, world = store.world;
    const hit = id && scene && world ? pickAt(e.clientX, e.clientY) : null;
    if (!id || !scene || !world || !hit) { ghost.hide(); place = null; return; }
    const t = toolOf(id);
    place = placeFor(t, t.presets[presetOf[id]] ?? t.presets[0]!, hit, scene, boxOf(world));
    ghost.show(place);
  };
  canvas.addEventListener("pointerdown", (e) => {
    press = null;
    if (!building() || e.button !== 0) return;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY };
    const mode = holding();
    if (mode !== "move" && mode !== "size" && mode !== "turn") return;
    const over = pickAt(e.clientX, e.clientY)?.ref ?? null;
    // Pressing on another thing with a key held picks it and carries on with it in the same drag.
    if (over && over.id !== store.picked?.id && !lock() && !gizmo.handleAt(e.clientX, e.clientY)) { pick(over); gizmo.draw(mode, lock()); }
    if (!gizmo.begin(e, mode, lock(), over)) return;
    canvas.setPointerCapture(e.pointerId);
    e.stopImmediatePropagation();
  }, { capture: true });
  canvas.addEventListener("pointermove", (e) => {
    if (!building()) return;
    if (gizmo.dragging()) { gizmo.move(e); e.stopImmediatePropagation(); return; }
    hover(e);
  }, { capture: true });
  canvas.addEventListener("pointerup", (e) => {
    if (!building()) return;
    if (gizmo.dragging()) {
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      press = null;
      endDrag();
      return;
    }
    const was = press;
    press = null;
    if (!was || was.id !== e.pointerId || Math.abs(e.clientX - was.x) + Math.abs(e.clientY - was.y) > CLICK) return;
    const scene = store.scene;
    const hit = pickAt(e.clientX, e.clientY);
    const id = inHand();
    if (id && scene) {
      hover(e);
      if (!place?.ok) return;
      const t = toolOf(id);
      if (!roomFor(scene, t.kind)) { ctx.toast("No room"); return; }
      const made = makeFor(t, t.presets[presetOf[id]] ?? t.presets[0]!, place, scene);
      if (made.rule && roomFor(scene, "rule")) scene.rules.push(made.rule);
      add(t.kind, made.entity);
      if (heldTool) placedWhileHeld = true;
      hover(e);
    } else if (holding() === "remove") { if (hit?.ref) remove(hit.ref); }
    else pick(hit?.ref ?? null);
  }, { capture: true });
  canvas.addEventListener("pointercancel", () => { press = null; endDrag(); }, { capture: true });
  canvas.addEventListener("pointerleave", () => { ghost.hide(); place = null; });

  ctx.frame(() => gizmo.draw(building() ? holding() : null, building() ? lock() : null));
  addEventListener("pagehide", () => void saver.now());
  show();
}
