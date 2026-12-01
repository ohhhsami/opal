// Build's belt at the bottom of the window (plan/36-own-worlds.md). Three groups on one glass bar: the six tools
// that place things, on keys 1 to 6; what is done to a picked thing, on the keys held for it (Q move, E size,
// R turn, T remove), which a press here also keeps on; and undo and redo. Every button is an icon whose name and
// key show when rested on. Over the bar, the few ready kinds of the tool in hand. Also the Build and Play switch,
// which lives in the panel.
import type { Ctx } from "../ctx.ts";
import type { IconName } from "../icon-paths.ts";
import { el, iconButton } from "../parts.ts";
import { seg } from "./form.ts";
import type { Mode as Held } from "./gizmo.ts";
import { ownPanel } from "./panel.ts";
import type { Mode } from "./store.ts";
import { TOOLS, toolOf, type ToolId } from "./tools.ts";

type Hold = Exclude<Held, null>;
const HOLDS: { id: Hold; label: string; icon: IconName; key: string }[] = [
  { id: "move", label: "Move", icon: "move", key: "Q" }, { id: "size", label: "Size", icon: "size", key: "E" },
  { id: "turn", label: "Turn", icon: "turn", key: "R" }, { id: "remove", label: "Remove", icon: "bin", key: "T" },
];

export type BeltHooks = { tool(id: ToolId): void; preset(index: number): void; hold(mode: Hold): void; undo(): void; redo(): void };

export function createBelt(ctx: Ctx, on: BeltHooks) {
  const presets = el("div", "own-presets glass", { role: "group", "aria-label": "Kinds" });
  const tools = el("div", "own-tools glass", { role: "toolbar", "aria-label": "Tools", "data-tip-side": "top" });
  const gap = (): HTMLElement => el("span", "own-gap", { "aria-hidden": "true" });
  const toolButtons = new Map<ToolId, HTMLButtonElement>();
  TOOLS.forEach((tool, i) => {
    const button = iconButton(tool.icon, tool.label, { className: "own-tool", keys: String(i + 1), size: 19, press: () => on.tool(tool.id) });
    button.setAttribute("aria-pressed", "false");
    toolButtons.set(tool.id, button);
    tools.append(button);
  });
  tools.append(gap());
  const holdButtons = new Map<Hold, HTMLButtonElement>();
  for (const hold of HOLDS) {
    const button = iconButton(hold.icon, hold.label, { className: "own-tool", keys: hold.key, size: 19, press: () => on.hold(hold.id) });
    button.setAttribute("aria-pressed", "false");
    holdButtons.set(hold.id, button);
    tools.append(button);
  }
  tools.append(gap(), iconButton("undo", "Undo", { className: "own-tool", keys: "⌘Z", size: 19, press: on.undo }), iconButton("redo", "Redo", { className: "own-tool", keys: "⇧⌘Z", size: 19, press: on.redo }));
  const box = el("div", "own-belt", {}, presets, tools);
  box.hidden = true;
  ctx.ui.append(box);
  let shown = "";

  return {
    /** Shows which tool is in hand and which of its kinds, and what is being done to the picked thing. */
    show(visible: boolean, active: ToolId | null, preset: number, holding: Held): void {
      box.hidden = !visible;
      const key = `${active}:${preset}:${holding}`;
      if (key === shown) return;
      shown = key;
      for (const [id, button] of toolButtons) button.setAttribute("aria-pressed", String(id === active));
      for (const [id, button] of holdButtons) button.setAttribute("aria-pressed", String(id === holding));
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

/** Build or Play, for whoever may build: in the panel, under the world's name. */
export function createModeSwitch(to: (mode: Mode) => void) {
  const box = ownPanel().modes;
  let shown = "";
  return {
    show(mode: Mode): void {
      if (shown === mode) return;
      shown = mode;
      const choice = seg([{ value: "build", label: "Build", icon: "edit" }, { value: "play", label: "Play", icon: "play" }], mode, to, "Mode");
      choice.dataset.fill = "";
      box.replaceChildren(choice);
    },
  };
}
