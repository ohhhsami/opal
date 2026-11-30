// Build's tool belt at the bottom of the window (plan/36-own-worlds.md): the six tools on keys 1 to 6, and over the
// one in hand its few ready kinds. Also the Build and Play switch at the top right, and inside Egg the one field
// that asks a hatchling.
import type { Ctx } from "../ctx.ts";
import { el, icon } from "../panel.ts";
import { seg } from "./form.ts";
import type { Mode } from "./store.ts";
import { TOOLS, toolOf, type ToolId } from "./tools.ts";

export function createBelt(ctx: Ctx, on: { tool(id: ToolId): void; preset(index: number): void }) {
  const presets = el("div", "own-presets", { role: "group", "aria-label": "Kinds" });
  const tools = el("div", "own-tools", { role: "toolbar", "aria-label": "Tools" });
  const buttons = new Map<ToolId, HTMLButtonElement>();
  TOOLS.forEach((tool, i) => {
    const button = el("button", "own-tool", { type: "button", "aria-pressed": "false", "aria-keyshortcuts": String(i + 1) }, icon(tool.icon, 18), el("span", "", {}, tool.label), el("kbd", "", {}, String(i + 1)));
    button.addEventListener("click", () => on.tool(tool.id));
    buttons.set(tool.id, button);
    tools.append(button);
  });
  const box = el("div", "own-belt", {}, presets, tools);
  box.hidden = true;
  ctx.ui.append(box);
  let shown = "";

  return {
    /** Shows which tool is in hand and which of its kinds. */
    show(visible: boolean, active: ToolId | null, preset: number): void {
      box.hidden = !visible;
      const key = `${active}:${preset}`;
      if (key === shown) return;
      shown = key;
      for (const [id, button] of buttons) button.setAttribute("aria-pressed", String(id === active));
      presets.replaceChildren();
      presets.hidden = active === null;
      if (active === null) return;
      toolOf(active).presets.forEach((p, i) => {
        const chip = el("button", "seg-one", { type: "button", "aria-pressed": String(i === preset) }, p.name);
        chip.addEventListener("click", () => on.preset(i));
        presets.append(chip);
      });
    },
  };
}

/** Build or Play, for whoever may build. */
export function createModeSwitch(ctx: Ctx, to: (mode: Mode) => void) {
  const box = el("div", "own-mode");
  box.hidden = true;
  ctx.ui.append(box);
  let shown = "";
  return {
    show(visible: boolean, mode: Mode): void {
      box.hidden = !visible;
      if (shown === mode) return;
      shown = mode;
      box.replaceChildren(seg([{ value: "build", label: "Build", icon: "edit" }, { value: "play", label: "Play", icon: "play" }], mode, to, "Mode"));
    },
  };
}

/** One field at the top, inside Egg: what is typed goes to the first hatchling. */
export function createAsk(ctx: Ctx, ask: (text: string) => void) {
  const input = el("input", "field own-ask-field", { type: "text", placeholder: "Ask", "aria-label": "Ask", autocomplete: "off", maxlength: "1000", enterkeyhint: "send" });
  const form = el("form", "own-ask", {}, icon("wand", 16), input);
  form.hidden = true;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    ask(text);
    ctx.canvas.focus({ preventScroll: true });
  });
  ctx.ui.append(form);
  return { show(visible: boolean): void { form.hidden = !visible; } };
}
