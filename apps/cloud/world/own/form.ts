// The few controls Build's inspector and the Worlds dialog are made of: a labelled row, a segmented choice, a
// switch, colour swatches, a pick-one list, and fields for words, a number and three numbers. Each takes the value
// it shows and says when it is changed. Text always goes in as text.
import type { Vec } from "@egg/schema/own-world";
import { STYLE } from "../config.ts";
import type { IconName } from "../icon-paths.ts";
import { el, icon } from "../panel.ts";

/** A label and its control, side by side. */
export const row = (label: string, ...controls: Node[]): HTMLElement => el("div", "own-row", {}, el("span", "own-label", {}, label), el("span", "own-control", {}, ...controls));
/** A label over its control, for a control that needs the width. */
export const stacked = (label: string, ...controls: Node[]): HTMLElement => el("div", "own-row own-row-stacked", {}, el("span", "own-label", {}, label), ...controls);

export type Choice<T extends string> = { value: T; label: string; icon?: IconName };
/** One of a few, side by side. */
export function seg<T extends string>(choices: readonly Choice<T>[], value: T, on: (value: T) => void, name = ""): HTMLElement {
  const box = el("div", "seg", { role: "radiogroup", ...(name ? { "aria-label": name } : {}) });
  const buttons = choices.map((choice) => {
    const button = el("button", "seg-one", { type: "button", role: "radio", "aria-checked": String(choice.value === value) }, ...(choice.icon ? [icon(choice.icon, 14)] : []), choice.label);
    button.addEventListener("click", () => {
      for (const other of buttons) other.setAttribute("aria-checked", String(other === button));
      on(choice.value);
    });
    return button;
  });
  box.append(...buttons);
  return box;
}

export function toggle(value: boolean, on: (value: boolean) => void, name: string): HTMLElement {
  const button = el("button", "own-switch", { type: "button", role: "switch", "aria-checked": String(value), "aria-label": name });
  button.addEventListener("click", () => {
    const next = button.getAttribute("aria-checked") !== "true";
    button.setAttribute("aria-checked", String(next));
    on(next);
  });
  return button;
}

/** The six accents, white, and any colour at all. */
export function swatches(value: string, on: (value: string) => void): HTMLElement {
  const box = el("div", "own-swatches");
  const custom = el("input", "own-colour", { type: "color", value: /^#[0-9a-f]{6}$/i.test(value) ? value : STYLE.white, "aria-label": "Colour" });
  const mark = (now: string): void => { for (const b of box.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.colour === now.toLowerCase())); };
  for (const colour of [...STYLE.accents, STYLE.white]) {
    const button = el("button", "own-swatch", { type: "button", "aria-label": colour, "aria-pressed": "false", "data-colour": colour });
    button.style.setProperty("--c", colour);
    button.addEventListener("click", () => { custom.value = colour; mark(colour); on(colour); });
    box.append(button);
  }
  custom.addEventListener("input", () => { mark(custom.value); on(custom.value.toLowerCase()); });
  box.append(custom);
  mark(value);
  return box;
}

export function select<T extends string>(choices: readonly { value: T; label: string }[], value: T, on: (value: T) => void, name = ""): HTMLSelectElement {
  const box = el("select", "field own-select", name ? { "aria-label": name } : {});
  for (const choice of choices) box.append(el("option", "", { value: choice.value }, choice.label));
  box.value = value;
  box.addEventListener("change", () => on(box.value as T));
  return box;
}

export function words(value: string, on: (value: string) => void, attrs: Record<string, string> = {}): HTMLInputElement {
  const input = el("input", "field", { type: "text", autocomplete: "off", spellcheck: "false", ...attrs });
  input.value = value;
  input.addEventListener("input", () => on(input.value));
  return input;
}

export function number(value: number, on: (value: number) => void, limits: { min?: number; max?: number; step?: number } = {}, name = ""): HTMLInputElement {
  const input = el("input", "field own-number", { type: "number", step: String(limits.step ?? 1), ...(limits.min === undefined ? {} : { min: String(limits.min) }), ...(limits.max === undefined ? {} : { max: String(limits.max) }), ...(name ? { "aria-label": name } : {}) });
  input.value = String(value);
  input.addEventListener("input", () => {
    const n = Number(input.value);
    if (input.value.trim() !== "" && Number.isFinite(n)) on(Math.min(limits.max ?? Infinity, Math.max(limits.min ?? -Infinity, n)));
  });
  return input;
}

export function slider(value: number, on: (value: number) => void, limits: { min: number; max: number; step: number }, name: string): HTMLInputElement {
  const input = el("input", "own-slider", { type: "range", min: String(limits.min), max: String(limits.max), step: String(limits.step), "aria-label": name });
  input.value = String(value);
  input.addEventListener("input", () => on(Number(input.value)));
  return input;
}

/** Three numbers: x, y, z. */
export function vec(value: Vec, on: (value: Vec) => void, step = 1): HTMLElement {
  const now: Vec = [value[0], value[1], value[2]];
  return el("span", "own-vec", {}, ...(["x", "y", "z"] as const).map((axis, i) => number(now[i]!, (n) => { now[i] = n; on([now[0], now[1], now[2]]); }, { step }, axis)));
}
