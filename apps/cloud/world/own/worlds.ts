// Worlds (plan/36-own-worlds.md): the person's own worlds, a field that finds live public ones by name, and New (a
// name, a kind, a size). In the shared world it is a tab of the panel; in a built world a sheet opened from its
// World tab. Going to a world is going to its address; inside Egg the visiting session goes along after the #.
import { OWN_KINDS, OWN_SIZES, OWN_TEMPLATES, type OwnKind, type OwnLive, type OwnSize, type OwnWorld } from "@egg/schema/own-world";
import { inEgg, token } from "../api.ts";
import type { Ctx, Services } from "../ctx.ts";
import { el, icon, iconButton } from "../parts.ts";
import { findWorlds, makeWorld, myWorlds, patchWorld, type OwnError } from "./api.ts";
import { backQuery } from "./between.ts";
import { initDomes } from "./domes.ts";
import { seg, words } from "./form.ts";
import { store, subscribe } from "./store.ts";

const cap = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
const FIND_AFTER_MS = 260;

/** What the panels press. Set when this part comes up. */
export const hooks = { open: (): void => undefined };

/** Goes to a world someone built, or with null back to the world everyone shares. */
export function go(ctx: Ctx, id: string | null): void {
  const p = ctx.me.pos;
  // Coming from the shared world, where the person stood goes along: a world's dome stands where its first visitor came from.
  // Leaving a world someone built, where its dome stands goes along: the person lands beside it (between.ts).
  const from = id && !ctx.own ? `?x=${Math.round(p.x)}&y=${Math.round(p.y)}&z=${Math.round(p.z)}` : backQuery();
  const session = inEgg ? (token ? `#egg&t=${encodeURIComponent(token)}` : "#egg") : "";
  const address = new URL(`${id ? `/w/${id}` : "/world"}${from}${session}`, location.origin);
  if (inEgg) address.searchParams.set("appearance", document.documentElement.dataset.eggMode ?? "light");
  location.assign(address.href);
}

export function init(ctx: Ctx): void {
  const body = el("div", ctx.own ? "sheet-body" : "worlds-view");
  /** Whether the list is in sight, and whether the person is in the middle of something in it. */
  let showing = (): boolean => false;
  let busy = (): boolean => false;
  if (ctx.own) {
    const shut = iconButton("close", "Close");
    const sheet = el("section", "sheet", { role: "dialog", "aria-modal": "true", "aria-label": "Worlds" }, el("header", "sheet-head", {}, el("h2", "sheet-title", {}, "Worlds"), shut), body);
    const backdrop = el("div", "backdrop", {}, sheet);
    backdrop.hidden = true;
    ctx.ui.append(backdrop);
    const close = (): void => { backdrop.hidden = true; ctx.canvas.focus({ preventScroll: true }); };
    shut.addEventListener("click", close);
    backdrop.addEventListener("pointerdown", (e) => { if (e.target === backdrop) close(); });
    ctx.onEscape(() => { if (backdrop.hidden) return false; close(); return true; });
    // With the sheet open, keys typed into it stay in it: the person does not fly off behind it.
    sheet.addEventListener("keydown", (e) => { if (e.key !== "Escape") e.stopPropagation(); });
    showing = () => !backdrop.hidden;
    busy = () => sheet.contains(document.activeElement);
    hooks.open = (): void => { fill(); backdrop.hidden = false; };
  } else {
    // The shared world: the panel's Worlds tab. It is read again each time the tab is come to, and when who the
    // person is becomes known.
    const panel = ctx.use.panel;
    panel.slot("worlds").append(body);
    showing = () => panel.tab() === "worlds";
    busy = () => body.contains(document.activeElement);
    hooks.open = (): void => { fill(); panel.show("worlds"); };
    ctx.on("tab", ({ tab }) => { if (tab === "worlds") fill(); });
    ctx.on("tell", (told) => { if (told.type === "ready" && showing() && !busy()) fill(); });
  }
  const fail = (e: unknown): void => ctx.toast((e as Error).message);

  const worldRow = (id: string, name: string, facts: (Node | string)[]): HTMLElement => {
    const line = el("button", "row", { type: "button" }, el("span", "world-tile", {}, icon("cube", 16)), el("span", "row-text", {}, el("span", "row-title", {}, name), el("span", "meta", {}, ...facts)));
    if (id === ctx.own) line.dataset.active = "";
    line.addEventListener("click", () => go(ctx, id));
    return line;
  };
  const liveRow = (w: OwnLive): HTMLElement => worldRow(w.id, w.name, [w.owner, el("span", "with-icon", {}, icon("together", 13), String(w.people))]);
  const mineRow = (w: OwnWorld): HTMLElement => {
    const row = worldRow(w.id, w.name, [cap(w.kind), el("span", "with-icon", {}, icon(w.visibility === "public" ? "eye" : "lock", 13), cap(w.visibility))]);
    if (ctx.own) return row;
    const place = iconButton("place", "Place in Everyone", { className: "btn" });
    place.addEventListener("click", async () => {
      place.disabled = true;
      const { x, y, z } = ctx.me.pos;
      try {
        await patchWorld(w.id, { visibility: "public", placement: { x, y, z } });
        go(ctx, w.id);
      } catch (err) { place.disabled = false; fail(err); }
    });
    return el("div", "own-world-placement", {}, row, place);
  };

  function fill(): void {
    // The person's own.
    const mine = el("div", "list sheet-list");
    const mineGroup = el("div", "group", {}, el("p", "group-name", {}, "Yours"), mine);
    mineGroup.hidden = true;
    void myWorlds().then(({ worlds }) => {
      mine.replaceChildren(...worlds.map(mineRow));
      mineGroup.hidden = worlds.length === 0;
    }, (e: unknown) => {
      if ((e as OwnError).status !== 401) { mine.replaceChildren(el("p", "empty", {}, (e as Error).message)); mineGroup.hidden = false; }
    });

    // Live and public, by name.
    const found = el("div", "list sheet-list");
    found.hidden = true;
    let asked = 0, wait = 0;
    const find = el("input", "", { type: "search", placeholder: "Find a live world", "aria-label": "Find a live world", autocomplete: "off", spellcheck: "false", maxlength: "96" });
    find.addEventListener("input", () => {
      clearTimeout(wait);
      wait = window.setTimeout(() => {
        const mineNow = (asked += 1);
        const q = find.value.trim();
        if (!q) { found.hidden = true; return; }
        void findWorlds(q).then(({ worlds }) => {
          if (mineNow !== asked) return;
          found.hidden = false;
          found.replaceChildren(...(worlds.length > 0 ? worlds.map(liveRow) : [el("p", "empty", {}, "Nothing live by that name")]));
        }, fail);
      }, FIND_AFTER_MS);
    });
    const finder = el("div", "stack", {}, el("label", "search-field", {}, icon("search", 16), find), found);

    // New: a name, a kind, a size.
    let kind: OwnKind = "room", size: OwnSize = "small";
    const facts = el("span", "meta");
    const say = (): void => { const [w, l, h] = OWN_TEMPLATES[kind][size]; facts.textContent = `${w} × ${l} × ${h}`; };
    const name = words("", () => undefined, { maxlength: "96", placeholder: "Name", "aria-label": "Name" });
    const make = el("button", "btn-primary", { type: "submit" }, "Make");
    const kinds = seg(OWN_KINDS.map((k) => ({ value: k, label: cap(k) })), kind, (k) => { kind = k; say(); }, "Kind");
    const sizes = seg(OWN_SIZES.map((s) => ({ value: s, label: cap(s) })), size, (s) => { size = s; say(); }, "Size");
    kinds.dataset.fill = sizes.dataset.fill = "";
    const form = el("form", "group", {}, el("p", "group-name", {}, "New"), el("div", "card", {}, name, kinds, sizes, el("div", "sheet-foot", {}, facts, make)));
    say();
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!name.value.trim()) { name.focus(); return; }
      make.disabled = true;
      void makeWorld({ name: name.value.trim(), kind, size }).then(({ world }) => go(ctx, world.id), (err: unknown) => {
        make.disabled = false;
        if ((err as OwnError).status === 401) (ctx.use as Partial<Services>).panel?.signIn();
        else fail(err);
      });
    });
    body.replaceChildren(mineGroup, finder, form);
  }

  subscribe((what) => {
    // The world's own record changed while the list is in sight: show it as it is now.
    if (what === "world" && store.world && showing() && !busy()) fill();
  });

  if (!ctx.own) initDomes(ctx, (id) => go(ctx, id));
}
