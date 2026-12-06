// A pop-up over the world: the frost (world.css, .backdrop) holding one dialog (.sheet) with a title, a close button
// and a body. Pressing the frost or Escape closes it. Worlds and Games stand on it: a new world, a new game and the
// conversation a game is made in are pop-ups. Their lists never are: those stay in the panel, top left.
import type { Ctx } from "./ctx.ts";
import { el, iconButton } from "./parts.ts";

export type Popup = ReturnType<typeof createPopup>;

/** `kind` names the pop-up for its own sheet of styles: `<kind>-sheet` in `<kind>-backdrop`. `closed` hears it go. */
export function createPopup(ctx: Ctx, label: string, opts: { kind?: string; closed?: () => void } = {}) {
  const title = el("h2", "sheet-title", {}, label);
  const shut = iconButton("close", "Close");
  const head = el("header", "sheet-head", {}, title, shut);
  const body = el("div", "sheet-body");
  const sheet = el("section", `sheet${opts.kind ? ` ${opts.kind}-sheet` : ""}`, { role: "dialog", "aria-modal": "true", "aria-label": label }, head, body);
  const backdrop = el("div", `backdrop${opts.kind ? ` ${opts.kind}-backdrop` : ""}`, {}, sheet);
  backdrop.hidden = true;
  ctx.ui.append(backdrop);

  const close = (): void => {
    if (backdrop.hidden) return;
    backdrop.hidden = true;
    opts.closed?.();
    ctx.canvas.focus({ preventScroll: true });
  };
  shut.addEventListener("click", close);
  backdrop.addEventListener("pointerdown", (e) => { if (e.target === backdrop) close(); });
  ctx.onEscape(() => { if (backdrop.hidden) return false; close(); return true; });
  // With it open, keys typed into it stay in it: the person does not fly off behind it.
  sheet.addEventListener("keydown", (e) => { if (e.key !== "Escape") e.stopPropagation(); });

  return {
    sheet, head, body, close,
    shown: (): boolean => !backdrop.hidden,
    open(): void { backdrop.hidden = false; },
    /** What it is called now: its title, and its name to a screen reader. */
    name(text: string): void { title.textContent = text; sheet.setAttribute("aria-label", text); },
  };
}
