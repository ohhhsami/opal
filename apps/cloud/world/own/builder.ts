// The builder: what a built world's panel holds in Build (plan/36-own-worlds.md). The scene being built, with add,
// rename, start here and remove; then one of three views: the things of the scene by kind (press one to pick it),
// its rules, and its settings (sky, light, gravity, whether it waits for everyone to be ready). Inside Egg, a field
// at the foot asks a hatchling. Nothing of the shared world's panel shows here.
import { OWN_LIMITS, type Block, type OwnScene, type Shape, type Spawn, type Words, type Zone } from "@egg/schema/own-world";
import type { Ctx } from "../ctx.ts";
import type { IconName } from "../icon-paths.ts";
import { el, icon, iconButton, small } from "../parts.ts";
import { add, newRule, roomFor } from "./edit.ts";
import { number, row, seg, select, toggle, words } from "./form.ts";
import { listOf, type Entity, type Kind } from "./model.ts";
import { ownPanel } from "./panel.ts";
import { doWord, fitRule, whenWord } from "./rule-form.ts";
import { pick, store } from "./store.ts";

type View = "things" | "rules" | "settings";
const KINDS: { kind: Kind; label: string; icon: IconName }[] = [
  { kind: "block", label: "Blocks", icon: "cube" }, { kind: "shape", label: "Shapes", icon: "layers" }, { kind: "spawn", label: "Players", icon: "person" },
  { kind: "screen", label: "Screens", icon: "screen" }, { kind: "text", label: "Words", icon: "text" }, { kind: "zone", label: "Zones", icon: "flag" },
];
/** A long scene shows this many of a kind; the rest are picked in the scene itself. */
const MOST = 120;
const DRAW_AFTER_MS = 120;
const cap = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** What a thing is called in the list, and its colour if it has one. */
function named(kind: Kind, e: Entity): { title: string; colour: string | null } {
  switch (kind) {
    case "block": { const b = e as Block; return { title: b.material.texture === "none" ? "Block" : cap(b.material.texture), colour: b.material.color }; }
    case "shape": { const s = e as Shape; return { title: cap(s.shape), colour: s.material.color }; }
    case "spawn": { const p = e as Spawn; return { title: p.label || "Player", colour: p.color }; }
    case "text": { const w = e as Words; return { title: w.value || "Words", colour: w.color }; }
    case "zone": return { title: (e as Zone).label || "Zone", colour: null };
    default: return { title: "Screen", colour: null };
  }
}

export type BuilderHooks = {
  toScene(id: string): void; addScene(): void; renameScene(name: string): void; startHere(): void; removeScene(): void;
  ask(text: string): void;
  /** A change still being typed or slid, and a change that is whole as it is made. */
  edited(): void; chose(): void;
};

export function createBuilder(ctx: Ctx, hooks: BuilderHooks) {
  const root = ownPanel().builder;
  let view: View = "things";
  let kind: Kind = "block";
  let renaming = false;

  const scenes = el("div", "own-scenes");
  // On a small window the view folds away under its tabs, so the scene stays in sight: pressing the chosen one folds and unfolds it.
  if (small()) root.dataset.folded = "";
  const tabs = seg<View>([{ value: "things", label: "Things" }, { value: "rules", label: "Rules" }, { value: "settings", label: "Settings" }], view, (v) => {
    if (v === view && small()) root.toggleAttribute("data-folded");
    else delete root.dataset.folded;
    view = v;
    draw();
  }, "Builder");
  tabs.dataset.fill = "";
  const body = el("div", "own-view");
  root.append(scenes, tabs, body);

  if (ctx.inEgg) {
    const input = el("input", "", { type: "text", placeholder: "Ask", "aria-label": "Ask", autocomplete: "off", maxlength: "1000", enterkeyhint: "send" });
    const form = el("form", "search-field own-ask", {}, icon("wand", 16), input);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = "";
      hooks.ask(text);
      ctx.canvas.focus({ preventScroll: true });
    });
    input.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); input.blur(); } });
    root.append(form);
  }

  /** The scene being built: pick another, add one, rename it, start visits in it, remove it. */
  function drawScenes(): void {
    const world = store.world;
    if (!world) return;
    const owner = store.role === "owner";
    if (renaming) {
      const now = world.scenes.find((s) => s.id === store.sceneId)?.name ?? "";
      const name = words(now, () => undefined, { maxlength: String(OWN_LIMITS.label), "aria-label": "Scene name" });
      const done = (keep: boolean): void => {
        if (!renaming) return;
        renaming = false;
        const next = name.value.trim();
        if (keep && next && next !== now) hooks.renameScene(next);
        drawScenes();
      };
      name.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") done(true); else if (e.key === "Escape") done(false); });
      name.addEventListener("blur", () => done(true));
      scenes.replaceChildren(name);
      name.focus();
      name.select();
      return;
    }
    const start = world.start === store.sceneId;
    const choose = select(world.scenes.map((s) => ({ value: s.id, label: `${s.name || s.id}${s.id === world.start ? " · start" : ""}` })), store.sceneId, hooks.toScene, "Scene");
    const more = iconButton("add", "Add scene", { press: hooks.addScene });
    more.disabled = world.scenes.length >= OWN_LIMITS.scenes;
    const rename = iconButton("edit", "Rename", { press: () => { renaming = true; drawScenes(); } });
    const first = iconButton("flag", start ? "Visits start here" : "Start here", { press: hooks.startHere });
    first.setAttribute("aria-pressed", String(start));
    first.disabled = start || !owner;
    const bin = iconButton("bin", "Remove scene", { className: "btn-quiet btn-danger" });
    bin.disabled = world.scenes.length < 2 || start;
    let armed = 0;
    bin.addEventListener("click", () => {
      // Asked once: the first press arms it, the second removes.
      if (!armed) { bin.dataset.armed = ""; armed = window.setTimeout(() => { armed = 0; delete bin.dataset.armed; }, 4000); return; }
      clearTimeout(armed);
      hooks.removeScene();
    });
    scenes.replaceChildren(choose, more, rename, first, bin);
  }

  /** What the scene holds, a kind at a time. */
  function things(scene: OwnScene): HTMLElement[] {
    const kinds = el("div", "seg own-kinds", { role: "radiogroup", "aria-label": "Kind", "data-fill": "" });
    for (const k of KINDS) {
      const button = el("button", "seg-one", { type: "button", role: "radio", "aria-checked": String(k.kind === kind), "aria-label": k.label }, icon(k.icon, 15), el("span", "own-count", {}, String(listOf(scene, k.kind).length)));
      button.addEventListener("click", () => { kind = k.kind; draw(); });
      kinds.append(button);
    }
    const all = listOf(scene, kind);
    const list = el("div", "list own-things");
    for (const e of all.slice(0, MOST)) {
      const { title, colour } = named(kind, e);
      const dot = el("span", "own-dot");
      if (colour) dot.style.setProperty("--c", colour);
      const line = el("button", "row", { type: "button" }, dot, el("span", "row-title", {}, title), el("span", "row-sub", {}, e.id));
      if (store.picked?.id === e.id) line.dataset.active = "";
      line.addEventListener("click", () => pick({ kind, id: e.id }));
      list.append(line);
    }
    if (all.length > MOST) list.append(el("p", "empty", {}, `${all.length - MOST} more`));
    if (all.length === 0) list.append(el("p", "empty", {}, `No ${KINDS.find((k) => k.kind === kind)!.label.toLowerCase()} yet`));
    queueMicrotask(() => list.querySelector("[data-active]")?.scrollIntoView({ block: "nearest" }));
    return [kinds, list];
  }

  function rules(scene: OwnScene): HTMLElement[] {
    const more = el("button", "btn btn-wide", { type: "button" }, icon("add", 15), "Rule");
    more.disabled = !roomFor(scene, "rule");
    more.addEventListener("click", () => { const rule = newRule(scene); fitRule(rule); add("rule", rule); });
    const list = el("div", "list own-things");
    for (const rule of scene.rules) {
      const line = el("button", "row own-rule", { type: "button" }, el("span", "row-sub", {}, whenWord(rule.when)), icon("back", 12), el("span", "row-title", {}, doWord(rule.do)));
      if (store.picked?.id === rule.id) line.dataset.active = "";
      line.addEventListener("click", () => pick({ kind: "rule", id: rule.id }));
      list.append(line);
    }
    return scene.rules.length > 0 ? [list, more] : [more];
  }

  function settings(scene: OwnScene): HTMLElement[] {
    const s = scene.settings;
    const sky = seg([{ value: "blank", label: "Blank" }, { value: "day", label: "Day" }, { value: "sunset", label: "Sunset" }, { value: "night", label: "Night" }], s.sky, (v) => { s.sky = v; hooks.chose(); }, "Sky");
    const light = seg([{ value: "even", label: "Even" }, { value: "dim", label: "Dim" }], s.light, (v) => { s.light = v; hooks.chose(); }, "Light");
    sky.dataset.fill = light.dataset.fill = "";
    return [
      el("div", "own-row own-row-stacked", {}, el("span", "own-label", {}, "Sky"), sky),
      row("Light", light),
      row("Gravity", number(Math.abs(s.gravity), (v) => { s.gravity = -Math.abs(v); hooks.edited(); }, { min: 0, max: 40, step: 0.1 }, "Gravity")),
      row("Start when ready", toggle(s.startOnReady, (v) => { s.startOnReady = v; hooks.chose(); }, "Start when ready")),
    ];
  }

  let drawn = "";
  function draw(): void {
    const scene = store.scene;
    if (!scene || store.mode !== "build") return;
    // Typing in a field here changes the scene, which asks for a redraw: the field being typed in is left alone.
    if (body.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement) return;
    const key = view === "things" ? `${kind}|${store.picked?.id}|${listOf(scene, kind).length}|${KINDS.map((k) => listOf(scene, k.kind).length)}|${listOf(scene, kind).slice(0, MOST).map((e) => `${e.id}:${named(kind, e).title}:${named(kind, e).colour}`).join(",")}`
      : view === "rules" ? `${store.picked?.id}|${scene.rules.map((r) => `${r.id}:${r.when}:${r.do}`).join(",")}`
      : JSON.stringify(scene.settings);
    if (`${view}|${store.sceneId}|${key}` === drawn) return;
    drawn = `${view}|${store.sceneId}|${key}`;
    body.dataset.view = view;
    body.replaceChildren(...(view === "things" ? things(scene) : view === "rules" ? rules(scene) : settings(scene)));
  }

  let due = 0;
  return {
    /** The scene changed: shown soon, once for many changes. */
    soon(): void { if (!due) due = window.setTimeout(() => { due = 0; draw(); }, DRAW_AFTER_MS); },
    /** The world or the scene shown changed. */
    scenes: drawScenes,
    /** Something was picked: its kind's list shows it, or the rules do. */
    picked(): void {
      const ref = store.picked;
      if (ref?.kind === "rule") view = "rules";
      else if (ref && KINDS.some((k) => k.kind === ref.kind)) { if (view === "rules") view = "things"; if (view === "things") kind = ref.kind; }
      for (const button of tabs.querySelectorAll("button")) button.setAttribute("aria-checked", String(button.textContent === cap(view)));
      draw();
    },
    draw,
  };
}
