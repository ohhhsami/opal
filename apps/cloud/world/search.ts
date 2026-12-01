// The Search tab: one field, results under it as you type. Choosing a result clears the list and carries the
// person to where the thing stands; a thing that stands nowhere yet is only shown in the inspector.
import type { WorldHit } from "@egg/schema/world";
import { search } from "./api.ts";
import { accent } from "./config.ts";
import type { Ctx } from "./ctx.ts";
import { picture } from "./inspector.ts";
import { el, icon } from "./parts.ts";
import { worldsMode } from "./world-search.ts";

const WAIT_MS = 220;

export function init(ctx: Ctx): void {
  const input = el("input", "", { type: "search", placeholder: "Search", "aria-label": "Search", autocomplete: "off", spellcheck: "false", enterkeyhint: "search", maxlength: "80" });
  const field = el("label", "search-field", {}, icon("search", 16), input);
  const form = el("form", "search-form", { role: "search" }, field);
  const list = el("div", "list panel-list");
  list.hidden = true;
  ctx.use.panel.slot("search").append(form, list);

  let timer = 0;
  /** Counts the questions asked, so an answer to an old one is dropped. */
  let asked = 0;

  const clear = (): void => {
    asked += 1;
    clearTimeout(timer);
    delete field.dataset.busy;
    list.replaceChildren();
    list.hidden = true;
  };

  const choose = async (hit: WorldHit): Promise<void> => {
    input.value = "";
    clear();
    input.blur();
    const place = hit.place;
    if (!place) { ctx.emit("hit", { hit }); return; }
    try {
      const arrived = await ctx.use.fly.travel({ x: place.x, y: place.y, z: place.z }, accent(place.tag));
      if (arrived) await ctx.use.fly.read(place);
    } catch (e) {
      ctx.toast((e as Error).message);
    }
  };

  const row = (hit: WorldHit): HTMLButtonElement => {
    const text = el("span", "row-text", {}, el("span", "row-title", {}, hit.title));
    if (hit.about) text.append(el("span", "row-sub", {}, hit.about));
    text.append(el("span", "meta with-icon", {}, icon("person", 12), hit.owner));
    const button = el("button", "row result", { type: "button" }, picture(hit, 18), text);
    button.addEventListener("click", () => void choose(hit));
    return button;
  };

  const run = async (): Promise<void> => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (!q) { clear(); return; }
    asked += 1;
    const mine = asked;
    field.dataset.busy = "";
    let hits: WorldHit[];
    try {
      ({ hits } = await search(q));
    } catch (e) {
      if (mine !== asked) return;
      clear();
      ctx.toast((e as Error).message);
      return;
    }
    if (mine !== asked) return;
    delete field.dataset.busy;
    list.replaceChildren(...(hits.length ? hits.map(row) : [el("p", "empty", {}, "Nothing found")]));
    list.hidden = false;
    list.scrollTop = 0;
  };

  input.addEventListener("input", () => {
    clearTimeout(timer);
    if (!input.value.trim()) { clear(); return; }
    timer = window.setTimeout(() => void run(), WAIT_MS);
  });
  // Enter asks now and gives the keys back to flying.
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void run();
    input.blur();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    input.blur();
  });
  ctx.on("tab", ({ tab }) => { if (tab === "search" && !ctx.narrow) input.focus(); });
  // Things, or the worlds people are in now (world-search.ts).
  worldsMode(ctx, { form, field, input, list, clear });
}
