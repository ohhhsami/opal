// Talk (plan/35-world.md): one field and twelve reactions. What is said is a bubble over a head and nothing else:
// no list, nothing kept. The page's own bubble is not drawn here either; it comes back from the world like anyone's.
import { REACTIONS, WORLD_TALK } from "@egg/schema/world";
import type { Ctx } from "./ctx.ts";
import { iconSvg } from "./draw.ts";
import { el } from "./panel.ts";

const typing = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");

export function init(ctx: Ctx): void {
  const say = (text: string): boolean => {
    if (ctx.use.net.send({ type: "say", text })) return true;
    ctx.toast("Offline");
    return false;
  };

  const field = el("input", "field chat-field", { type: "text", maxlength: String(WORLD_TALK.sayMax), placeholder: "Say something", "aria-label": "Say something", autocomplete: "off", enterkeyhint: "send" });
  const reactions = REACTIONS.map((name) => {
    const label = name.charAt(0).toUpperCase() + name.slice(1);
    const button = el("button", "chat-reaction", { type: "button", "aria-label": label, title: label });
    // The page's own drawing, by name: nothing anyone typed.
    button.innerHTML = iconSvg(name, 26);
    button.addEventListener("click", (e) => {
      say(`:${name}:`);
      // A press with the pointer gives the keys back to flying. One from the keyboard stays where it is.
      if (e.detail > 0) button.blur();
    });
    return button;
  });
  const signIn = el("button", "btn chat-sign-in", { type: "button" }, "Sign in");
  signIn.hidden = true;
  signIn.addEventListener("click", () => ctx.use.panel.signIn());
  const view = el("div", "chat", {}, field, el("div", "chat-reactions", { role: "group", "aria-label": "Reactions" }, ...reactions), signIn);
  // The panel is there once every part has come up.
  queueMicrotask(() => ctx.use.panel.slot("chat").append(view));

  // Someone not signed in watches: they are not shown to others and cannot talk.
  let ready = false;
  const guest = (is: boolean): void => {
    field.disabled = is;
    for (const button of reactions) button.disabled = is;
    // The way in is at the top of the panel. Here the field only says why it is still.
    signIn.hidden = true;
    field.placeholder = is ? "Sign in to talk" : "Say something";
  };
  ctx.on("meta", (meta) => { if (!ready) guest(!meta.me); });
  ctx.on("tell", (told) => {
    if (told.type === "ready") { ready = true; guest(told.guest); }
    else if (told.type === "refused" && told.what === "say") ctx.toast(told.message);
  });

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
      // Not sent: the words stay in the field.
      if (!text || say(text)) close(e.shiftKey);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(false);
    }
  });

  addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    e.preventDefault();
    ctx.use.panel.show("chat");
    if (field.disabled) { signIn.focus(); return; }
    field.focus();
    field.select();
  });
}
