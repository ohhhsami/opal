// One world conversation, for whoever builds a world inside Opal. Its button is on Build's belt (belt.ts) and its
// window opens over the belt, as the dock's box does over its rail. It can be dragged, or move to a browser window
// of its own. While Opal works the button carries a dot and the line of what it is doing.
import { watchAppearance } from "../../frame/appearance.ts";
import type { Ctx } from "../ctx.ts";
import { el, iconButton } from "../parts.ts";
import { worldAsk } from "./ask.ts";

export function worldAskWindow(ctx: Ctx, worldId: string) {
  const button = iconButton("wand", "Ask Opal", { className: "own-tool own-ai-button", size: 19 });
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-controls", "world-ai");
  const pop = iconButton("open", "Pop out AI window");
  const shut = iconButton("close", "Close AI window");
  const head = el("header", "own-ai-head", {}, el("h2", "sheet-title", {}, "Ask Opal"), pop, shut);
  const { form, progress, lines } = worldAsk(worldId, (line, active) => {
    button.setAttribute("aria-label", active && line ? `Ask Opal · ${line}` : "Ask Opal");
    button.toggleAttribute("data-working", active);
  });
  const pane = el("section", "glass own-ai-window", { role: "dialog", id: "world-ai", "aria-label": "Ask Opal" }, head, progress, lines, form);
  pane.hidden = true;
  button.setAttribute("aria-expanded", "false");
  ctx.ui.append(pane);
  let child: Window | null = null;
  let stopTheme: (() => void) | null = null;
  let allowed = true;

  const visible = (open: boolean) => {
    pane.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) pane.querySelector("input")?.focus();
  };
  const dock = (open: boolean) => {
    stopTheme?.();
    stopTheme = null;
    const other = child;
    child = null;
    delete pane.dataset.detached;
    ctx.ui.append(pane);
    pop.hidden = false;
    if (other && !other.closed) other.close();
    visible(open && allowed);
  };
  function close() {
    if (child) dock(false);
    else visible(false);
    if (allowed) button.focus();
  }
  button.addEventListener("click", () => {
    if (child && !child.closed) { child.focus(); return; }
    // Pressed again it folds away, as the dock's box does.
    visible(pane.hidden);
  });
  shut.addEventListener("click", close);
  pane.addEventListener("keydown", e => {
    e.stopPropagation();
    if (e.key === "Escape") close();
  });
  pop.addEventListener("click", () => {
    const other = window.open("/_egg/ai-popup.html", "_blank", "popup,width=480,height=600");
    if (!other) { ctx.toast("Allow pop-ups to open a separate window"); return; }
    child = other;
  });
  window.addEventListener("message", e => {
    const other = child;
    if (!other || e.source !== other || e.origin !== location.origin || e.data?.type !== "egg:world-ai-ready") return;
    stopTheme = watchAppearance(dark => { other.document.documentElement.dataset.eggMode = dark ? "dark" : "light"; });
    pane.dataset.detached = "";
    pop.hidden = true;
    other.document.body.append(pane);
    other.addEventListener("pagehide", () => { if (child === other) dock(false); }, { once: true });
    pane.querySelector("input")?.focus();
  });
  window.addEventListener("pagehide", () => { if (child) dock(false); });

  let grip: { x: number; y: number } | null = null;
  head.addEventListener("pointerdown", e => {
    if (child || e.button !== 0 || (e.target as Element).closest("button")) return;
    const box = pane.getBoundingClientRect();
    grip = { x: e.clientX - box.left, y: e.clientY - box.top };
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener("pointermove", e => {
    if (!grip) return;
    pane.style.left = `${Math.max(0, Math.min(innerWidth - pane.offsetWidth, e.clientX - grip.x))}px`;
    pane.style.top = `${Math.max(0, Math.min(innerHeight - head.offsetHeight, e.clientY - grip.y))}px`;
    pane.style.bottom = pane.style.right = "auto";
    pane.style.translate = "none";
  });
  head.addEventListener("lostpointercapture", () => { grip = null; });
  window.addEventListener("resize", () => { if (pane.style.left) pane.removeAttribute("style"); });

  return { button, allow(value: boolean) { allowed = value; if (!value && !pane.hidden) close(); } };
}
