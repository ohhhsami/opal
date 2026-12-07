// The movement keys, small at the bottom right: W over A S D, each drawn as a key, lit while held (plan/35-world.md,
// The person). Only with a mouse and keyboard: on touch it is not there.
import type { Ctx } from "./ctx.ts";
import { el } from "./parts.ts";

/** Which drawn key each pressed key lights. */
const LIGHTS: Record<string, string> = { w: "w", arrowup: "w", a: "a", arrowleft: "a", s: "s", arrowdown: "s", d: "d", arrowright: "d" };

const editable = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !== null;

export function init(ctx: Ctx): void {
  const cap = (key: string): HTMLElement => el("kbd", "key-cap", { "data-key": key }, key.toUpperCase());
  const caps = { w: cap("w"), a: cap("a"), s: cap("s"), d: cap("d") };
  const box = el("div", "move-keys", { "aria-hidden": "true" }, caps.w, caps.a, caps.s, caps.d);
  ctx.ui.append(box);

  const light = (key: string, on: boolean): void => {
    const name = LIGHTS[key.toLowerCase()];
    if (name) caps[name as keyof typeof caps].toggleAttribute("data-down", on);
  };
  addEventListener("keydown", (e) => { if (!editable(e.target) && !e.metaKey && !e.ctrlKey && !e.altKey) light(e.key, true); });
  addEventListener("keyup", (e) => light(e.key, false));
  addEventListener("blur", () => { for (const one of Object.values(caps)) one.removeAttribute("data-down"); });
}
