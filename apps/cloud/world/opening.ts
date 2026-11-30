// Opening a published thing from the world: inside Egg it opens as any published thing does there, on the web in
// the world's own window over the scene. Either way the world is told, so the thing moves up.
import { tellEgg } from "./api.ts";
import type { Ctx } from "./ctx.ts";
import { el, icon } from "./panel.ts";

/** Closes the window that is open, when one is. */
let close: (() => void) | null = null;
let wired = false;

const typing = (target: EventTarget | null): boolean =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable);

export function openThing(ctx: Ctx, thing: { id: string; title: string }): void {
  ctx.use.net?.send({ type: "opened", thing: thing.id });
  if (ctx.inEgg) tellEgg({ type: "egg:open", id: thing.id, title: thing.title });
  else show(ctx, thing);
}

function show(ctx: Ctx, thing: { id: string; title: string }): void {
  close?.();
  if (!wired) {
    wired = true;
    // Added at the first opening, so it is asked before whatever lies under the window.
    ctx.onEscape(() => { if (!close) return false; close(); return true; });
    // With the window open, keys that are not typed into a field go no further: the person stays where they are.
    addEventListener("keydown", (e) => { if (close && e.key !== "Escape" && !typing(e.target)) e.stopPropagation(); }, true);
  }

  const address = `/s/${encodeURIComponent(thing.id)}`;
  const backdrop = el("button", "thing-backdrop", { type: "button", tabindex: "-1", "aria-label": "Close" });
  const frame = el("iframe", "thing-frame", { src: address, title: thing.title, allow: "fullscreen; clipboard-write" });
  const out = el("a", "btn btn-icon", { href: address, target: "_blank", rel: "noopener", "aria-label": "Open in a new tab", title: "Open in a new tab" }, icon("open", 16));
  const shut = el("button", "btn btn-icon", { type: "button", "aria-label": "Close" }, icon("close", 16));
  const head = el("header", "thing-head", {}, el("strong", "thing-title", {}, thing.title), out, shut);
  const win = el("section", "thing-window", { role: "dialog", "aria-modal": "true", "aria-label": thing.title }, head, frame);

  const back = document.activeElement;
  close = (): void => {
    close = null;
    backdrop.remove();
    win.remove();
    if (back instanceof HTMLElement && back.isConnected) back.focus();
  };
  backdrop.addEventListener("click", () => close?.());
  shut.addEventListener("click", () => close?.());
  document.body.append(backdrop, win);
  // The keys belong to the thing while it is open.
  frame.addEventListener("load", () => { if (close && win.isConnected) frame.focus(); }, { once: true });
  frame.focus();
}
