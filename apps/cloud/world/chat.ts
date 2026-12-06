// Talk (plan/35-world.md): one field and twelve reactions. What is said is a bubble over a head and nothing else:
// no list, nothing kept. The page's own bubble is not drawn here either; it comes back from the world like anyone's.
// A guest has no field, and only the glad reactions. With someone simulated being spoken to (plan/51-personality.md)
// the words go to it and not to the world, and it is named above the field.
import { GUEST_REACTIONS, REACTIONS, WORLD_TALK, type Reaction } from "@egg/schema/world";
import type { Ctx } from "./ctx.ts";
import { creatureName, paint } from "./creatures.ts";
import { iconSvg } from "./draw.ts";
import { el, iconButton } from "./parts.ts";

const typing = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");

export function init(ctx: Ctx): void {
  const say = (text: string): boolean => {
    if (ctx.use.sims.talking()) return ctx.use.sims.say(text);
    if (ctx.use.net.send({ type: "say", text })) return true;
    ctx.toast("Offline");
    return false;
  };

  const field = el("input", "field chat-field", { type: "text", maxlength: String(WORLD_TALK.sayMax), placeholder: "Say something", "aria-label": "Say something", autocomplete: "off", enterkeyhint: "send" });
  const reactions = REACTIONS.map((name) => {
    const label = name.charAt(0).toUpperCase() + name.slice(1);
    const button = el("button", "chat-reaction", { type: "button", "aria-label": label, "data-reaction": name });
    // The page's own drawing, by name: nothing anyone typed.
    button.innerHTML = iconSvg(name, 22);
    button.addEventListener("click", (e) => {
      say(`:${name}:`);
      // A press with the pointer gives the keys back to flying. One from the keyboard stays where it is.
      if (e.detail > 0) button.blur();
    });
    return button;
  });
  // The one being spoken to, and the way to stop.
  const toFace = el("span", "face");
  const toName = el("span", "row-title");
  const to = el("div", "chat-to", {}, toFace, toName, iconButton("close", "Stop talking", { press: () => ctx.use.sims.talk(null) }));
  to.hidden = true;
  const view = el("div", "chat", {}, to, field, el("div", "chat-reactions", { role: "group", "aria-label": "Reactions", "data-tip-side": "top" }, ...reactions));
  // The panel is there once every part has come up.
  queueMicrotask(() => ctx.use.panel.slot("chat").append(view));

  // Someone not signed in is seen and hears, and may cheer: no words, only the glad reactions. The way in is at the
  // panel's top.
  let ready = false, visiting = false;
  const guest = (is: boolean): void => {
    visiting = is;
    // Words to someone simulated stay on this computer, so inside Opal a guest may say them too.
    field.hidden = is && !(ctx.inEgg && ctx.use.sims.talking());
    for (const button of reactions) button.hidden = is && !GUEST_REACTIONS.includes(button.dataset.reaction as Reaction);
  };
  ctx.on("meta", (meta) => { if (!ready) guest(!meta.me); });
  ctx.on("tell", (told) => {
    if (told.type === "ready") { ready = true; guest(told.guest); }
    else if (told.type === "refused" && told.what === "say") ctx.toast(told.message);
  });

  ctx.on("sim", ({ sim }) => {
    to.hidden = !sim;
    field.placeholder = sim ? `Say something to ${creatureName(sim.ref)}` : "Say something";
    guest(visiting);
    if (!sim) return;
    paint(toFace, sim.ref, sim.id);
    toName.textContent = creatureName(sim.ref);
    ctx.use.panel.show("chat");
    if (!field.hidden && !ctx.narrow) field.focus();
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
    if (field.hidden) return;
    ctx.use.panel.show("chat");
    field.focus();
    field.select();
  });
}
