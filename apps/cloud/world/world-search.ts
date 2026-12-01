// The second way the Search tab looks (plan/36-own-worlds.md): Worlds. It lists the worlds people have built that
// are public and have someone in them now, all of them when nothing is typed. Choosing one flies the person to its
// dome and says what it is. The tab's own field and list are used; while Worlds is chosen what is typed is asked of
// worlds here, and never reaches the search of things.
import type { OwnLive } from "@egg/schema/own-world";
import type { Ctx } from "./ctx.ts";
import { findWorlds } from "./own/api.ts";
import { showWorld } from "./own/domes.ts";
import { el, icon } from "./parts.ts";

type Mode = "things" | "worlds";
const WAIT_MS = 220;
const cap = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** What the Search tab hands over: its form, its field and input, its list, and how it clears what it was showing. */
export type SearchParts = { form: HTMLFormElement; field: HTMLElement; input: HTMLInputElement; list: HTMLElement; clear: () => void };

export function worldsMode(ctx: Ctx, parts: SearchParts): void {
  const { form, field, input, list } = parts;
  let mode: Mode = "things";
  let timer = 0;
  /** Counts the questions asked, so an answer to an old one is dropped. */
  let asked = 0;
  const was = input.placeholder;

  const things = el("button", "seg-one", { type: "button", role: "radio" }, "Things");
  const worlds = el("button", "seg-one", { type: "button", role: "radio" }, "Worlds");
  const modes = el("div", "seg search-modes", { role: "radiogroup", "aria-label": "Search" }, things, worlds);
  form.before(modes);

  const empty = (): void => {
    asked += 1;
    clearTimeout(timer);
    delete field.dataset.busy;
    list.replaceChildren();
    list.hidden = true;
  };

  const choose = (live: OwnLive): void => {
    input.value = "";
    empty();
    input.blur();
    showWorld(live);
  };

  const row = (live: OwnLive): HTMLButtonElement => {
    const facts = el("span", "meta", {}, el("span", "with-icon", {}, icon("person", 12), live.owner), cap(live.kind), el("span", "with-icon", {}, icon("together", 12), String(live.people)));
    const button = el("button", "row result world-result", { type: "button" }, el("span", "world-tile", {}, icon("cube", 18)), el("span", "row-text", {}, el("span", "row-title", {}, live.name), facts));
    button.addEventListener("click", () => choose(live));
    return button;
  };

  /** Asks for the live worlds by what is typed. With nothing typed: all of them. */
  const run = async (): Promise<void> => {
    clearTimeout(timer);
    const q = input.value.trim();
    const mine = (asked += 1);
    field.dataset.busy = "";
    let found: OwnLive[];
    try {
      found = (await findWorlds(q)).worlds;
    } catch (e) {
      if (mine !== asked) return;
      empty();
      ctx.toast((e as Error).message);
      return;
    }
    if (mine !== asked || mode !== "worlds") return;
    delete field.dataset.busy;
    list.replaceChildren(...(found.length ? found.map(row) : [el("p", "empty", {}, q ? "Nothing found" : "Nobody is in one now")]));
    list.hidden = false;
    list.scrollTop = 0;
  };

  const set = (next: Mode): void => {
    mode = next;
    things.setAttribute("aria-checked", String(mode === "things"));
    worlds.setAttribute("aria-checked", String(mode === "worlds"));
    input.placeholder = mode === "worlds" ? "Worlds" : was;
    // Whatever the other way was showing or still asking for is let go.
    parts.clear();
    empty();
    if (mode === "worlds") void run();
    // Back to things with something typed: it is asked of things, as if it had just been typed.
    else if (input.value.trim()) input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  things.addEventListener("click", () => set("things"));
  worlds.addEventListener("click", () => set("worlds"));
  things.setAttribute("aria-checked", "true");
  worlds.setAttribute("aria-checked", "false");

  // Heard on the way down to the field, before the tab's own search hears it. In Worlds it goes no further.
  form.addEventListener("input", (e) => {
    if (mode !== "worlds") return;
    e.stopPropagation();
    clearTimeout(timer);
    timer = window.setTimeout(() => void run(), WAIT_MS);
  }, true);
  (form.parentElement ?? form).addEventListener("submit", (e) => {
    if (mode !== "worlds") return;
    e.preventDefault();
    e.stopPropagation();
    void run();
    input.blur();
  }, true);
  // Coming back to the tab, or to its field, with the list put away: the worlds live now are shown again.
  input.addEventListener("focus", () => { if (mode === "worlds" && list.hidden) void run(); });
  ctx.on("tab", ({ tab }) => { if (tab === "search" && mode === "worlds") void run(); });
}
