// Worlds, in the panel (plan/36-own-worlds.md): one button that opens a glass dialog with the person's own worlds,
// a field that finds live public ones by name, and New. In a world of someone's own it also has the way back to
// Everyone, and for the owner the world's name, the line about it, who sees it, and Remove. Going to a world is
// going to its address; inside Egg the visiting session goes along after the #.
import { OWN_KINDS, OWN_SIZES, OWN_TEMPLATES, type OwnKind, type OwnLive, type OwnSize, type OwnWorld } from "@egg/schema/own-world";
import { inEgg, token } from "../api.ts";
import type { Ctx, Services } from "../ctx.ts";
import { el, icon } from "../panel.ts";
import { findWorlds, makeWorld, myWorlds, patchWorld, removeWorld, type OwnError } from "./api.ts";
import { initDomes } from "./domes.ts";
import { seg, stacked, words } from "./form.ts";
import { store, subscribe } from "./store.ts";

const cap = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
const FIND_AFTER_MS = 260;

export function init(ctx: Ctx): void {
  /** Goes to a world of someone's own, or with null back to the world everyone shares. */
  const go = (id: string | null): void => {
    const p = ctx.me.pos;
    // Coming from the shared world, where the person stood goes along: a world's dome stands where its first visitor came from.
    const from = id && !ctx.own ? `?x=${Math.round(p.x)}&y=${Math.round(p.y)}&z=${Math.round(p.z)}` : "";
    const session = inEgg ? (token ? `#egg&t=${encodeURIComponent(token)}` : "#egg") : "";
    location.assign(`${id ? `/w/${id}` : "/world"}${from}${session}`);
  };

  const opener = el("button", "btn", { type: "button" }, icon("cube", 16), "Worlds");
  let placed = false;
  ctx.frame(() => {
    if (placed) return;
    const slot = ctx.ui.querySelector(".panel-extra");
    if (!slot) return;
    slot.append(opener);
    placed = true;
  });

  const body = el("div", "own-dialog-body stack");
  const shut = el("button", "btn-quiet btn-icon", { type: "button", "aria-label": "Close" }, icon("close", 16));
  const dialog = el("section", "own-dialog", { role: "dialog", "aria-modal": "true", "aria-label": "Worlds" }, el("div", "own-head", {}, el("strong", "", {}, "Worlds"), shut), body);
  const backdrop = el("div", "own-backdrop", {}, dialog);
  backdrop.hidden = true;
  ctx.ui.append(backdrop);
  const close = (): void => { backdrop.hidden = true; ctx.canvas.focus({ preventScroll: true }); };
  shut.addEventListener("click", close);
  backdrop.addEventListener("pointerdown", (e) => { if (e.target === backdrop) close(); });
  ctx.onEscape(() => { if (backdrop.hidden) return false; close(); return true; });
  const fail = (e: unknown): void => ctx.toast((e as Error).message);

  const worldRow = (id: string, name: string, facts: (Node | string)[]): HTMLElement => {
    const line = el("button", "row own-world", { type: "button" }, el("strong", "own-world-name", {}, name), el("span", "meta", {}, ...facts));
    if (id === ctx.own) line.setAttribute("data-active", "");
    line.addEventListener("click", () => go(id));
    return line;
  };
  const liveRow = (w: OwnLive): HTMLElement => worldRow(w.id, w.name, [el("span", "with-icon", {}, icon("person", 13), w.owner), el("span", "with-icon", {}, icon("together", 13), String(w.people))]);
  const mineRow = (w: OwnWorld): HTMLElement => worldRow(w.id, w.name, [cap(w.kind), el("span", "with-icon", {}, icon(w.visibility === "public" ? "eye" : "lock", 13), cap(w.visibility))]);

  /** The owner's own settings for the world being shown. */
  function settings(world: OwnWorld): HTMLElement {
    let timer = 0;
    const patch: { name?: string; about?: string } = {};
    const later = (): void => {
      clearTimeout(timer);
      timer = window.setTimeout(() => { const sent = { ...patch }; delete patch.name; delete patch.about; void patchWorld(world.id, sent).catch(fail); }, 700);
    };
    const name = words(world.name, (v) => { if (v.trim()) { patch.name = v.trim(); later(); } }, { maxlength: "96", "aria-label": "Name" });
    const about = words(world.about, (v) => { patch.about = v.trim(); later(); }, { maxlength: "240", "aria-label": "About", placeholder: "About" });
    const seen = seg([{ value: "private", label: "Private", icon: "lock" }, { value: "public", label: "Public", icon: "eye" }], world.visibility, (visibility) => void patchWorld(world.id, { visibility }).catch(fail), "Who sees it");
    const bin = el("button", "btn-quiet", { type: "button" }, icon("bin", 16), "Remove");
    let sure = false;
    bin.addEventListener("click", () => {
      // Asked once: the first press arms it, the second removes.
      if (!sure) { sure = true; bin.className = "btn-primary"; bin.lastChild!.textContent = "Remove for good"; window.setTimeout(() => { sure = false; bin.className = "btn-quiet"; bin.lastChild!.textContent = "Remove"; }, 5000); return; }
      void removeWorld(world.id).then(() => go(null), fail);
    });
    return el("div", "card stack", {}, name, about, el("div", "own-foot", {}, seen, bin));
  }

  function fill(): void {
    const parts: HTMLElement[] = [];
    if (ctx.own) {
      const back = el("button", "btn", { type: "button" }, icon("home", 16), "Everyone");
      back.addEventListener("click", () => go(null));
      parts.push(back);
      if (store.world && store.role === "owner") parts.push(settings(store.world));
    }

    // The person's own.
    const mine = el("div", "list own-list");
    mine.append(el("p", "empty", {}, "…"));
    parts.push(mine);
    void myWorlds().then(({ worlds }) => {
      mine.replaceChildren(...(worlds.length > 0 ? worlds.map(mineRow) : []));
      mine.hidden = worlds.length === 0;
    }, (e: unknown) => {
      // Not signed in: one button, and the page's own way of signing in.
      if ((e as OwnError).status !== 401) { mine.replaceChildren(el("p", "empty", {}, (e as Error).message)); return; }
      const signIn = el("button", "btn", { type: "button" }, icon("person", 16), "Sign in");
      signIn.addEventListener("click", () => (ctx.use as Partial<Services>).panel?.signIn());
      mine.replaceChildren(signIn);
    });

    // Live and public, by name.
    const found = el("div", "list own-list");
    found.hidden = true;
    let asked = 0, wait = 0;
    const find = words("", (q) => {
      clearTimeout(wait);
      wait = window.setTimeout(() => {
        const mineNow = (asked += 1);
        if (!q.trim()) { found.hidden = true; return; }
        void findWorlds(q.trim()).then(({ worlds }) => {
          if (mineNow !== asked) return;
          found.hidden = false;
          found.replaceChildren(...(worlds.length > 0 ? worlds.map(liveRow) : [el("p", "empty", {}, "Nothing live by that name")]));
        }, fail);
      }, FIND_AFTER_MS);
    }, { type: "search", placeholder: "Find a live world", "aria-label": "Find a live world" });
    parts.push(el("label", "search-field own-find", {}, icon("search", 16), find), found);
    find.classList.add("search-input");

    // New: a name, a kind, a size.
    let kind: OwnKind = "room", size: OwnSize = "small";
    const facts = el("span", "meta");
    const say = (): void => { const [w, l, h] = OWN_TEMPLATES[kind][size]; facts.textContent = `${w} × ${l} × ${h}`; };
    const name = words("", () => undefined, { maxlength: "96", placeholder: "Name", "aria-label": "Name" });
    const make = el("button", "btn-primary", { type: "submit" }, icon("add", 16), "Make");
    const form = el("form", "card stack own-new", {},
      stacked("New", name),
      seg(OWN_KINDS.map((k) => ({ value: k, label: cap(k) })), kind, (k) => { kind = k; say(); }, "Kind"),
      seg(OWN_SIZES.map((s) => ({ value: s, label: cap(s) })), size, (s) => { size = s; say(); }, "Size"),
      el("div", "own-foot", {}, facts, make));
    say();
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!name.value.trim()) { name.focus(); return; }
      make.disabled = true;
      void makeWorld({ name: name.value.trim(), kind, size }).then(({ world }) => go(world.id), (err: unknown) => {
        make.disabled = false;
        if ((err as OwnError).status === 401) (ctx.use as Partial<Services>).panel?.signIn();
        else fail(err);
      });
    });
    parts.push(form);
    body.replaceChildren(...parts);
  }

  opener.addEventListener("click", () => { fill(); backdrop.hidden = false; });
  subscribe((what) => {
    if (what !== "world" || !store.world) return;
    // The panel says where this is: the world's name in place of Everyone.
    const title = ctx.ui.querySelector(".panel-title");
    if (title) title.textContent = store.world.name;
    // The world's own record changed while the dialog is open: show it as it is now.
    if (!backdrop.hidden && !dialog.contains(document.activeElement)) fill();
  });

  if (!ctx.own) initDomes(ctx, go);
}
