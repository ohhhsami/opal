// Worlds (plan/36-own-worlds.md): a field, and under it the person's own worlds. Typing narrows them and finds the
// live public ones by that name. New is a pop-up (a name, a kind, a size). The list is always in the panel, top
// left: a tab of it in the shared world, and in a built world the panel's own page, opened from its World tab.
// Going to a world is going to its address; inside Opal the visiting session goes along after the #.
import { OWN_KINDS, OWN_SIZES, OWN_TEMPLATES, type OwnKind, type OwnLive, type OwnSize, type OwnWorld } from "@egg/schema/own-world";
import { inEgg, token } from "../api.ts";
import type { Ctx, Services } from "../ctx.ts";
import { el, icon, iconButton } from "../parts.ts";
import { createPopup } from "../popup.ts";
import { findWorlds, makeWorld, myWorlds, patchWorld, type OwnError } from "./api.ts";
import { backQuery } from "./between.ts";
import { initDomes } from "./domes.ts";
import { ownPanel } from "./panel.ts";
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
  const fail = (e: unknown): void => ctx.toast((e as Error).message);
  const signIn = (): void => (ctx.use as Partial<Services>).panel?.signIn();
  /** The person's own, as last read. Null: not read yet. `guest`: there is no one to read them for. */
  let mine: OwnWorld[] | null = null;
  let guest = false;
  let live: OwnLive[] = [];
  let query = "";

  const find = el("input", "", { type: "search", placeholder: "Search worlds", "aria-label": "Search worlds", autocomplete: "off", spellcheck: "false", maxlength: "96" });
  const field = el("label", "search-field", {}, icon("search", 16), find);
  const anew = iconButton("add", "New world", { className: "btn-primary" });
  const list = el("div", "owned-list");
  const view = el("div", "owned", {}, el("div", "owned-top", {}, field, anew), list);

  // Where the list stands: the panel's Worlds tab, or in a built world the panel's Worlds page.
  const sheet = ctx.own ? ownPanel().page("Worlds") : null;
  const showing = (): boolean => (sheet ? sheet.shown() : ctx.use.panel.tab() === "worlds");
  if (sheet) {
    sheet.body.append(view);
    hooks.open = (): void => { read(); sheet.open(); };
  } else {
    // It is read again each time the tab is come to, and when who the person is becomes known.
    const panel = ctx.use.panel;
    panel.slot("worlds").append(view);
    hooks.open = (): void => { read(); panel.show("worlds"); };
    ctx.on("tab", ({ tab }) => { if (tab === "worlds") read(); });
    ctx.on("tell", (told) => { if (told.type === "ready" && showing()) read(); });
  }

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
  const group = (name: string, rows: HTMLElement[]): HTMLElement => el("div", "group", {}, el("p", "group-name", {}, name), el("div", "list", {}, ...rows));

  function draw(): void {
    if (guest) {
      const enter = el("button", "btn-primary", { type: "button" }, "Sign in");
      enter.addEventListener("click", signIn);
      list.replaceChildren(...(live.length ? [group("Live", live.map(liveRow))] : []), el("div", "owned-empty", {}, enter));
      return;
    }
    if (!mine) { list.replaceChildren(); return; }
    if (!query) {
      list.replaceChildren(mine.length ? el("div", "list", { "aria-label": "Your worlds" }, ...mine.map(mineRow)) : el("p", "empty", {}, "No worlds yet"));
      return;
    }
    // With something typed: the person's own by that name, then the live public ones.
    const q = query.toLowerCase();
    const own = mine.filter((w) => w.name.toLowerCase().includes(q));
    const others = live.filter((w) => !own.some((o) => o.id === w.id));
    const parts = [...(own.length ? [group("Yours", own.map(mineRow))] : []), ...(others.length ? [group("Live", others.map(liveRow))] : [])];
    list.replaceChildren(...(parts.length ? parts : [el("p", "empty", {}, "Nothing by that name")]));
  }

  function read(): void {
    void myWorlds().then(({ worlds }) => { mine = worlds; guest = false; draw(); }, (e: unknown) => {
      if ((e as OwnError).status === 401) { guest = true; mine = null; draw(); }
      else list.replaceChildren(el("p", "empty", {}, (e as Error).message));
    });
  }

  let asked = 0, wait = 0;
  find.addEventListener("input", () => {
    query = find.value.trim();
    if (!query) live = [];
    draw();
    clearTimeout(wait);
    const now = (asked += 1);
    if (!query) { delete field.dataset.busy; return; }
    field.dataset.busy = "";
    wait = window.setTimeout(() => {
      void findWorlds(query).then(({ worlds }) => {
        if (now !== asked) return;
        delete field.dataset.busy;
        live = worlds;
        draw();
      }, (e: unknown) => { if (now === asked) { delete field.dataset.busy; fail(e); } });
    }, FIND_AFTER_MS);
  });

  // New: a name, a kind, a size, in a pop-up of its own.
  const fresh = createPopup(ctx, "New world");
  let kind: OwnKind = "room", size: OwnSize = "small";
  const facts = el("span", "meta");
  const say = (): void => { const [w, l, h] = OWN_TEMPLATES[kind][size]; facts.textContent = `${w} × ${l} × ${h}`; };
  const name = words("", () => undefined, { maxlength: "96", placeholder: "Name", "aria-label": "Name" });
  const make = el("button", "btn-primary", { type: "submit" }, "Make");
  const kinds = seg(OWN_KINDS.map((k) => ({ value: k, label: cap(k) })), kind, (k) => { kind = k; say(); }, "Kind");
  const sizes = seg(OWN_SIZES.map((s) => ({ value: s, label: cap(s) })), size, (s) => { size = s; say(); }, "Size");
  kinds.dataset.fill = sizes.dataset.fill = "";
  const form = el("form", "stack new-world", {}, name, kinds, sizes, el("div", "sheet-foot", {}, facts, make));
  fresh.body.append(form);
  say();
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!name.value.trim()) { name.focus(); return; }
    make.disabled = true;
    void makeWorld({ name: name.value.trim(), kind, size }).then(({ world }) => go(ctx, world.id), (err: unknown) => {
      make.disabled = false;
      if ((err as OwnError).status === 401) { fresh.close(); signIn(); }
      else fail(err);
    });
  });
  anew.addEventListener("click", () => {
    if (guest) { signIn(); return; }
    fresh.open();
    name.focus();
  });

  subscribe((what) => {
    // The world's own record changed while the list is in sight: show it as it is now.
    if (what === "world" && store.world && showing()) read();
  });

  if (!ctx.own) initDomes(ctx, (id) => go(ctx, id));
}
