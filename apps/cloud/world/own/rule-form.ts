// A rule in the inspector (plan/36-own-worlds.md): when, and do, each with only the fields it reads. What a rule
// happens to and what it acts on are picked from the things the scene has, by their labels.
import { STYLE } from "../config.ts";
import type { OwnScene, OwnWorld, Rule, RuleDo, RuleWhen } from "@egg/schema/own-world";
import { el } from "../parts.ts";
import { number, row, seg, select, stacked, swatches, vec, words } from "./form.ts";

const WHENS: { value: RuleWhen; label: string }[] = [
  { value: "zone_enter", label: "Enters a zone" }, { value: "zone_exit", label: "Leaves a zone" }, { value: "key_press", label: "Presses a key" },
  { value: "scene_start", label: "Scene starts" }, { value: "timer", label: "Time passes" }, { value: "all_ready", label: "All ready" },
];
const DOS: { value: RuleDo; label: string }[] = [
  { value: "set_visible", label: "Show or hide" }, { value: "set_material", label: "Colour" }, { value: "move_platform", label: "Move a platform" },
  { value: "set_text", label: "Set words" }, { value: "set_screen_state", label: "Set a screen" }, { value: "toggle_effect", label: "Effect" },
  { value: "push", label: "Push" }, { value: "teleport", label: "Move the person" }, { value: "switch_scene", label: "Change scene" }, { value: "start_scene", label: "Start scene" },
];
export const whenWord = (when: RuleWhen): string => WHENS.find((w) => w.value === when)?.label ?? when;
export const doWord = (does: RuleDo): string => DOS.find((d) => d.value === does)?.label ?? does;

type Named = { value: string; label: string };
const named = (list: readonly { id: string }[], label: (e: never) => string): Named[] => list.map((e) => ({ value: e.id, label: label(e as never) || e.id }));
/** What a rule's `do` may act on. */
function targets(does: RuleDo, scene: OwnScene, world: OwnWorld): Named[] {
  const blocks = named(scene.blocks, (b: { id: string }) => b.id), shapes = named(scene.shapes, (s: { id: string }) => s.id);
  const screens = named(scene.screens, (s: { id: string }) => s.id), texts = named(scene.texts, (t: { value: string }) => t.value);
  switch (does) {
    case "move_platform": return [...shapes, ...blocks];
    case "set_material": return [...shapes, ...blocks];
    case "set_visible": return [...shapes, ...blocks, ...screens, ...texts];
    case "toggle_effect": return named(scene.effects, (e: { effect: string; target: string }) => `${e.effect} on ${e.target}`);
    case "set_text": return texts;
    case "set_screen_state": return screens;
    case "switch_scene": case "start_scene": return world.scenes.map((s) => ({ value: s.id, label: s.name || s.id }));
    default: return [];
  }
}

/** Leaves a rule with only what its `do` reads, each with something in it. */
export function fitRule(rule: Rule): void {
  const keep = { ...rule };
  for (const key of ["force", "at", "delta", "ms", "loop", "material", "visible", "on", "text", "path", "value"] as const) delete rule[key];
  switch (rule.do) {
    case "push": rule.force = keep.force ?? [0, 20, 0]; break;
    case "teleport": rule.at = keep.at ?? [0, 4.5, 0]; break;
    case "move_platform": rule.delta = keep.delta ?? [10, 0, 0]; rule.ms = keep.ms ?? 3000; rule.loop = keep.loop ?? "pingpong"; break;
    case "set_material": rule.material = keep.material ?? { color: STYLE.accents[0] }; break;
    case "set_visible": rule.visible = keep.visible ?? true; break;
    case "toggle_effect": if (keep.on !== undefined) rule.on = keep.on; break;
    case "set_text": rule.text = keep.text ?? ""; break;
    case "set_screen_state": rule.path = keep.path ?? "state.value"; rule.value = keep.value ?? ""; break;
    default:
  }
  if (rule.when !== "zone_enter" && rule.when !== "zone_exit") rule.from = null;
  if (rule.when !== "key_press") rule.key = null;
  else rule.key ??= "space";
}

/** The unit of the number beside it. */
const seconds = (): HTMLElement => el("span", "own-unit", {}, "s");

/** What was typed as a value for a screen: a number, yes or no, or the words themselves. */
const valueOf = (text: string): unknown => (text === "true" ? true : text === "false" ? false : text.trim() !== "" && Number.isFinite(Number(text)) ? Number(text) : text);

/** The fields of one rule. `edited` is called on every change; `again` when the fields themselves must be laid out anew. */
export function ruleForm(rule: Rule, scene: OwnScene, world: OwnWorld, edited: () => void, again: () => void): HTMLElement[] {
  const out: HTMLElement[] = [];
  const any: Named = { value: "", label: "Any" };
  const pickNamed = (label: string, list: Named[], value: string | null, on: (id: string | null) => void): void => {
    const known = value && !list.some((n) => n.value === value) ? [{ value, label: value }] : [];
    out.push(row(label, select([any, ...known, ...list], value ?? "", (id) => { on(id || null); edited(); }, label)));
  };

  out.push(row("When", select(WHENS, rule.when, (when) => { rule.when = when; fitRule(rule); edited(); again(); }, "When")));
  if (rule.when === "zone_enter" || rule.when === "zone_exit") pickNamed("Zone", named(scene.zones, (z: { label: string }) => z.label), rule.from, (id) => { rule.from = id; });
  if (rule.when === "key_press") out.push(row("Key", words(rule.key ?? "", (key) => { rule.key = key.trim().toLowerCase() || null; edited(); }, { maxlength: "24", placeholder: "space" })));
  if (rule.when !== "scene_start") out.push(row("After", number(rule.afterMs / 1000, (s) => { rule.afterMs = Math.round(s * 1000); edited(); }, { min: 0, max: 600, step: 0.5 }, "Seconds"), seconds()));

  out.push(row("Do", select(DOS, rule.do, (does) => { rule.do = does; rule.to = null; fitRule(rule); edited(); again(); }, "Do")));
  const list = targets(rule.do, scene, world);
  if (rule.do !== "push" && rule.do !== "teleport") pickNamed(rule.do === "switch_scene" || rule.do === "start_scene" ? "Scene" : "On", list, rule.to, (id) => { rule.to = id; });
  switch (rule.do) {
    case "push": out.push(row("Force", vec(rule.force ?? [0, 0, 0], (v) => { rule.force = v; edited(); }))); break;
    case "teleport": out.push(row("To", vec(rule.at ?? [0, 4.5, 0], (v) => { rule.at = v; edited(); }))); break;
    case "move_platform":
      out.push(row("By", vec(rule.delta ?? [0, 0, 0], (v) => { rule.delta = v; edited(); })));
      out.push(row("Takes", number((rule.ms ?? 3000) / 1000, (s) => { rule.ms = Math.max(1, Math.round(s * 1000)); edited(); }, { min: 0.1, max: 600, step: 0.5 }, "Seconds"), seconds()));
      out.push(row("Then", seg([{ value: "once", label: "Stays" }, { value: "pingpong", label: "Back" }, { value: "loop", label: "Again" }], rule.loop ?? "pingpong", (loop) => { rule.loop = loop; edited(); }, "Then")));
      break;
    case "set_material": out.push(stacked("Colour", swatches(rule.material?.color ?? STYLE.white, (color) => { rule.material = { ...rule.material, color }; edited(); }))); break;
    case "set_visible": out.push(row("To", seg([{ value: "show", label: "Show" }, { value: "hide", label: "Hide" }], rule.visible === false ? "hide" : "show", (v) => { rule.visible = v === "show"; edited(); }, "To"))); break;
    case "toggle_effect": out.push(row("To", seg([{ value: "flip", label: "Flip" }, { value: "on", label: "On" }, { value: "off", label: "Off" }], rule.on === undefined ? "flip" : rule.on ? "on" : "off", (v) => { if (v === "flip") delete rule.on; else rule.on = v === "on"; edited(); }, "To"))); break;
    case "set_text": out.push(row("Words", words(rule.text ?? "", (text) => { rule.text = text; edited(); }, { maxlength: "160" }))); break;
    case "set_screen_state":
      out.push(row("Place", words(rule.path ?? "", (path) => { rule.path = path.trim(); edited(); }, { maxlength: "120", placeholder: "state.score" })));
      out.push(row("Value", words(rule.value === undefined || rule.value === null ? "" : String(rule.value), (text) => { rule.value = valueOf(text); edited(); }, { maxlength: "200" })));
      break;
    default:
  }
  return out;
}
