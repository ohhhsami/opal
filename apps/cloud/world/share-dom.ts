// What the Share and Live tabs and the voice row are built from, on top of the panel's own two helpers: a button,
// a pill, a field, a kind's icon. Other people's words (names, titles) only ever go in as text.
import type { ShareKind } from "@egg/schema/world";
import type { IconName } from "./icon-paths.ts";
import { el, icon } from "./parts.ts";

export type PillState = "idle" | "live" | "starting" | "draft" | "offline";
export const KIND_LABEL: Record<ShareKind, string> = { screen: "Screen", camera: "Video", audio: "Voice", voice: "Voice", game: "Game" };
export const KIND_ICON: Record<ShareKind, IconName> = { screen: "screen", camera: "camera", audio: "voice", voice: "voice", game: "game" };

/** A kind's icon on a round tile in the kind's colour. */
export function kindIcon(kind: ShareKind): HTMLSpanElement {
  const span = icon(KIND_ICON[kind], 16);
  span.classList.add("kind");
  span.dataset.kind = kind;
  return span;
}

/** A button with an icon, words, or both. With an icon alone it is a circle, and `label` is its name: the tip layer shows it. */
export function button(className: string, o: { icon?: IconName; text?: string; label?: string; press?: () => void }): HTMLButtonElement {
  const b = el("button", o.icon && !o.text ? `${className} btn-icon` : className, { type: "button" });
  if (o.icon) b.append(icon(o.icon, 16));
  if (o.text) b.append(el("span", "", {}, o.text));
  if (o.label) b.setAttribute("aria-label", o.label);
  if (o.press) b.addEventListener("click", o.press);
  return b;
}

export const pill = (text: string, state: PillState): HTMLSpanElement => el("span", "pill", { "data-state": state }, text);

/** A text field. Escape in it leaves the field and closes nothing behind it. */
export function field(placeholder: string, max: number): HTMLInputElement {
  const input = el("input", "field", { type: "text", placeholder, "aria-label": placeholder, autocomplete: "off", spellcheck: "false", maxlength: String(max) });
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    input.blur();
  });
  return input;
}
