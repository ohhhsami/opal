// Talk, the first tile of the dock's Talk (plan/35-world.md): twelve reactions and one field, to everyone near. What is said is a
// bubble over a head and nothing else: no list, nothing kept. The page's own bubble is not drawn here either; it
// comes back from the world like anyone's. A guest has no field, and only the glad reactions. Words to one person or
// one simulated are the next tile's (chat.ts).
import { GUEST_REACTIONS, REACTIONS, WORLD_TALK, type Reaction } from "@egg/schema/world";
import type { Ctx } from "./ctx.ts";
import { iconSvg } from "./draw.ts";
import { el } from "./parts.ts";

export const typing = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");

/**
 * A field that says its words on Enter. `say` returns false when they were not said, and they then stay in the
 * field. Shift and Enter keeps the keys for the next thing; Escape gives them back to flying.
 */
export function sayField(className: string, say: (text: string) => boolean): HTMLInputElement {
  const field = el("input", `field ${className}`, { type: "text", maxlength: String(WORLD_TALK.sayMax), placeholder: "Say something", "aria-label": "Say something", autocomplete: "off", enterkeyhint: "send" });
  // A field that keeps the keys leaves the person unable to fly, so letting go is done three times over.
  const release = (): void => {
    const blur = (): void => { if (document.activeElement === field) field.blur(); };
    blur();
    queueMicrotask(blur);
    requestAnimationFrame(blur);
  };
  const close = (keep: boolean): void => {
    field.value = "";
    if (keep) field.focus();
    else release();
  };
  field.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter" && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      const text = field.value.trim();
      if (!text || say(text)) close(e.shiftKey);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(false);
    }
  });
  return field;
}

export function init(ctx: Ctx): void {
  const say = (text: string): boolean => {
    if (ctx.use.net.send({ type: "say", text })) return true;
    ctx.toast("Offline");
    return false;
  };

  const field = sayField("talk-field", say);
  const reactions = REACTIONS.map((name) => {
    const label = name.charAt(0).toUpperCase() + name.slice(1);
    const button = el("button", "talk-reaction", { type: "button", "aria-label": label, "data-reaction": name });
    // The page's own drawing, by name: nothing anyone typed.
    button.innerHTML = iconSvg(name, 22);
    button.addEventListener("click", (e) => {
      say(`:${name}:`);
      // A press with the pointer gives the keys back to flying. One from the keyboard stays where it is.
      if (e.detail > 0) button.blur();
    });
    return button;
  });
  // The walking voice sits beside the field (share-panel.ts puts it in this row).
  const row = el("div", "talk-row", {}, field);
  const view = el("div", "talk", {}, el("div", "talk-reactions", { role: "group", "aria-label": "Reactions", "data-tip-side": "top" }, ...reactions), row);
  // The dock is there once every part has come up.
  queueMicrotask(() => ctx.use.panel.slot("talk").append(view));

  // Someone not signed in is seen and hears, and may cheer: no words, only the glad reactions. The way in is at the
  // panel's top.
  let ready = false;
  const guest = (is: boolean): void => {
    field.hidden = is;
    for (const button of reactions) button.hidden = is && !GUEST_REACTIONS.includes(button.dataset.reaction as Reaction);
  };
  ctx.on("meta", (meta) => { if (!ready) guest(!meta.me); });
  ctx.on("tell", (told) => {
    if (told.type === "ready") { ready = true; guest(told.guest); }
    else if (told.type === "refused" && told.what === "say") ctx.toast(told.message);
  });

  // The key for saying something: the open chat's field if Chat is showing one, else this one.
  addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    e.preventDefault();
    if (ctx.use.chat.focus() || field.hidden) return;
    ctx.use.panel.show("talk");
    field.focus();
    field.select();
  });
}
