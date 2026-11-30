// Build's inspector, at the right (plan/36-own-worlds.md): only what the picked thing has. With nothing picked it
// holds the scene's own settings and its rules. Every change goes into the scene at once.
import { SHAPES, TEXTURES, type Block, type Effect, type OwnScene, type Rule, type Screen, type Shape, type Spawn, type Words, type Zone } from "@egg/schema/own-world";
import type { Ctx } from "../ctx.ts";
import { el, icon } from "../panel.ts";
import { add, commit, effectsOn, newRule, remove, roomFor, touched } from "./edit.ts";
import { number, row, seg, select, slider, stacked, swatches, toggle, words } from "./form.ts";
import { find, freshId, type Entity, type Kind, type Ref } from "./model.ts";
import { doWord, fitRule, ruleForm, whenWord } from "./rule-form.ts";
import { drawPage, pictureSize } from "./screen-texture.ts";
import { pick, store } from "./store.ts";
import { screenState } from "./things.ts";

const TITLE: Record<Kind, string> = { block: "Block", shape: "Shape", screen: "Screen", text: "Words", spawn: "Player", zone: "Zone", effect: "Effect", rule: "Rule" };
const FACING = [{ value: "fixed" as const, label: "Fixed" }, { value: "billboard" as const, label: "Faces you" }, { value: "upright" as const, label: "Upright" }];
const cap = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

export type InspectorHooks = { copy(): void; scenes(): HTMLElement | null };

export function createInspector(ctx: Ctx, hooks: InspectorHooks) {
  const box = el("aside", "own-inspector", { "aria-label": "Inspector" });
  box.hidden = true;
  ctx.ui.append(box);
  let settle = 0;
  /** A change made here: drawn now, and remembered and saved once the typing or sliding stops. */
  const edited = (): void => {
    touched();
    clearTimeout(settle);
    settle = window.setTimeout(commit, 400);
  };
  /** A change that is whole as it is made: a choice, a switch. */
  const chose = (): void => { clearTimeout(settle); commit(); };

  function material(m: Block["material"], out: HTMLElement[]): void {
    out.push(row("Colour", swatches(m.color, (c) => { m.color = c; edited(); })));
    out.push(row("Texture", select(TEXTURES.map((t) => ({ value: t, label: cap(t) })), m.texture, (t) => { m.texture = t; chose(); }, "Texture")));
    out.push(row("Glow", slider(m.glow, (g) => { m.glow = g; edited(); }, { min: 0, max: 2, step: 0.1 }, "Glow")));
  }
  function effectRow(scene: OwnScene, id: string, colour: string, out: HTMLElement[]): void {
    const on = effectsOn(scene, id)[0];
    out.push(row("Effect", seg([{ value: "none", label: "None" }, { value: "sparkles", label: "Sparkles" }, { value: "trail", label: "Trail" }], on?.effect ?? "none", (kind) => {
      scene.effects = scene.effects.filter((e) => e.target !== id);
      if (kind !== "none" && roomFor(scene, "effect")) scene.effects.push({ id: freshId(scene, "effect"), effect: kind, target: id, color: colour, on: true } satisfies Effect);
      chose();
    }, "Effect")));
  }

  function fields(ref: Ref, e: Entity, scene: OwnScene): HTMLElement[] {
    const out: HTMLElement[] = [];
    switch (ref.kind) {
      case "block": {
        const b = e as Block;
        material(b.material, out);
        out.push(row("Hidden", toggle(b.hidden, (v) => { b.hidden = v; chose(); }, "Hidden")));
        effectRow(scene, b.id, b.material.color, out);
        break;
      }
      case "shape": {
        const s = e as Shape;
        out.push(row("Shape", select(SHAPES.map((k) => ({ value: k, label: cap(k) })), s.shape, (k) => { s.shape = k; chose(); }, "Shape")));
        material(s.material, out);
        out.push(row("Solid", toggle(s.solid, (v) => { s.solid = v; chose(); }, "Solid")));
        out.push(row("Carries", toggle(s.carries, (v) => { s.carries = v; chose(); }, "Carries")));
        out.push(row("Facing", seg(FACING, s.facing, (f) => { s.facing = f; chose(); }, "Facing")));
        out.push(row("Hidden", toggle(s.hidden, (v) => { s.hidden = v; chose(); }, "Hidden")));
        effectRow(scene, s.id, s.material.color, out);
        break;
      }
      case "screen": {
        const s = e as Screen;
        const size = pictureSize(s.size[0], s.size[1]);
        const preview = el("canvas", "own-preview", { width: String(size.width), height: String(size.height), "aria-label": "Preview" });
        let asked = 0, wait = 0;
        const show = (): void => {
          const mine = (asked += 1);
          void drawPage(s.html, screenState(s, new Map()), size.width, size.height).then((canvas) => { if (mine === asked) preview.getContext("2d")?.drawImage(canvas, 0, 0); }).catch(() => undefined);
        };
        const page = el("textarea", "field own-page", { spellcheck: "false", rows: "9", "aria-label": "Page", maxlength: "60000" });
        page.value = s.html;
        page.addEventListener("input", () => { s.html = page.value; edited(); clearTimeout(wait); wait = window.setTimeout(show, 300); });
        show();
        out.push(stacked("Page", page), preview);
        out.push(row("Facing", seg(FACING, s.facing, (f) => { s.facing = f; chose(); }, "Facing")));
        break;
      }
      case "text": {
        const w = e as Words;
        out.push(row("Words", words(w.value, (v) => { w.value = v; edited(); }, { maxlength: "160" })));
        out.push(row("Colour", swatches(w.color, (c) => { w.color = c; edited(); })));
        out.push(row("Facing", seg(FACING, w.facing, (f) => { w.facing = f; chose(); }, "Facing")));
        break;
      }
      case "spawn": {
        const p = e as Spawn;
        out.push(row("Label", words(p.label, (v) => { p.label = v; edited(); }, { maxlength: "80" })));
        out.push(row("Colour", swatches(p.color, (c) => { p.color = c; edited(); })));
        out.push(row("Jumps", toggle(p.jump, (v) => { p.jump = v; chose(); }, "Jumps")));
        out.push(row("View", seg([{ value: "third", label: "Behind" }, { value: "first", label: "Eyes" }, { value: "top", label: "Above" }], p.view, (v) => { p.view = v; chose(); }, "View")));
        break;
      }
      case "zone": {
        const z = e as Zone;
        out.push(row("Label", words(z.label, (v) => { z.label = v; edited(); }, { maxlength: "80" })));
        break;
      }
      case "rule":
        if (store.world) out.push(...ruleForm(e as Rule, scene, store.world, edited, () => { chose(); render(); }));
        break;
      default:
    }
    return out;
  }

  /** With nothing picked: the scene's sky, light and pull, and its rules. */
  function sceneFields(scene: OwnScene): HTMLElement[] {
    const s = scene.settings;
    const out: HTMLElement[] = [];
    const scenes = hooks.scenes();
    if (scenes) out.push(scenes);
    out.push(row("Sky", seg([{ value: "blank", label: "Blank" }, { value: "day", label: "Day" }, { value: "sunset", label: "Sunset" }, { value: "night", label: "Night" }], s.sky, (v) => { s.sky = v; chose(); }, "Sky")));
    out.push(row("Light", seg([{ value: "even", label: "Even" }, { value: "dim", label: "Dim" }], s.light, (v) => { s.light = v; chose(); }, "Light")));
    out.push(row("Gravity", number(Math.abs(s.gravity), (v) => { s.gravity = -Math.abs(v); edited(); }, { min: 0, max: 40, step: 0.1 }, "Gravity")));
    out.push(row("Ready first", toggle(s.startOnReady, (v) => { s.startOnReady = v; chose(); }, "Starts when everyone is ready")));

    const more = el("button", "btn btn-icon", { type: "button", "aria-label": "Add a rule" }, icon("add", 16));
    more.disabled = !roomFor(scene, "rule");
    more.addEventListener("click", () => { const rule = newRule(scene); fitRule(rule); add("rule", rule); });
    out.push(el("div", "own-head", {}, el("strong", "", {}, "Rules"), more));
    const list = el("div", "own-rules");
    for (const rule of scene.rules) {
      const line = el("button", "row own-rule", { type: "button" }, el("span", "own-rule-when", {}, whenWord(rule.when)), el("span", "own-rule-do", {}, doWord(rule.do)));
      line.addEventListener("click", () => pick({ kind: "rule", id: rule.id }));
      list.append(line);
    }
    if (scene.rules.length > 0) out.push(list);
    return out;
  }

  function render(): void {
    const scene = store.scene;
    box.hidden = store.mode !== "build" || !scene;
    if (box.hidden || !scene) return;
    const ref = store.picked;
    const e = find(scene, ref);
    if (!ref || !e) { box.replaceChildren(el("div", "own-head", {}, el("strong", "", {}, "Scene")), ...sceneFields(scene)); return; }
    const shut = el("button", "btn-quiet btn-icon", { type: "button", "aria-label": "Close" }, icon("close", 16));
    shut.addEventListener("click", () => pick(null));
    const copy = el("button", "btn btn-icon", { type: "button", "aria-label": "Duplicate" }, icon("copy", 16));
    copy.addEventListener("click", hooks.copy);
    copy.hidden = ref.kind === "rule";
    const bin = el("button", "btn btn-icon", { type: "button", "aria-label": "Remove" }, icon("bin", 16));
    bin.addEventListener("click", () => remove(ref));
    box.replaceChildren(el("div", "own-head", {}, el("strong", "", {}, TITLE[ref.kind]), copy, bin, shut), ...fields(ref, e, scene));
  }

  return { render, element: box };
}
