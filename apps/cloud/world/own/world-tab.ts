// The World tab of a built world's panel: its address to copy, who is inside, what kind and size it is, the way
// back to Everyone and to other worlds. Its owner also has its name and the line about it, who sees it, who may
// build it (account names) and Remove, which asks once.
import { OWN_LIMITS, type OwnWorld } from "@egg/schema/own-world";
import { face, isSpecies, speciesFor } from "../creatures.ts";
import type { Ctx, Services } from "../ctx.ts";
import { el, icon, iconButton } from "../parts.ts";
import { patchWorld, removeWorld, type WorldPatch } from "./api.ts";
import { seg, words } from "./form.ts";
import { say, store, subscribe } from "./store.ts";
import { go, hooks } from "./worlds.ts";

const cap = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
const SAVE_AFTER_MS = 700;
const ARMED_MS = 5000;

export function createWorldTab(ctx: Ctx, slot: HTMLElement, inside: () => number): void {
  const use = ctx.use as Partial<Services>;
  const fail = (e: unknown): void => ctx.toast((e as Error).message);
  // From the top: the address, who sees it and who may build; who is inside; then its name, what it is, and the ways out.
  const top = el("div", "stack");
  const people = el("div", "list world-people");
  const peopleGroup = el("div", "group", {}, el("p", "group-name", {}, "Inside"), people);
  const about = el("div", "stack");
  slot.append(top, peopleGroup, about);

  /** Sends a change to the world's record and shows the record as the network now has it. */
  const patch = (world: OwnWorld, change: WorldPatch): Promise<void> => patchWorld(world.id, change).then((answer) => { store.world = answer.world; say("world"); }, fail);

  /** The field a builder's name is typed into, as it is now. */
  let adder: HTMLInputElement | null = null;
  function builders(world: OwnWorld): HTMLElement {
    const chips = el("div", "chips");
    for (const name of world.editors) {
      const out = iconButton("close", `Remove ${name}`, { size: 11, press: () => void patch(world, { editors: world.editors.filter((n) => n !== name) }) });
      chips.append(el("span", "chip", {}, name, out));
    }
    const add = words("", () => undefined, { maxlength: "40", placeholder: "Account name", "aria-label": "Account name", enterkeyhint: "done" });
    add.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.stopPropagation(); add.blur(); return; }
      if (e.key !== "Enter") return;
      e.preventDefault();
      const name = add.value.trim();
      if (!name || world.editors.includes(name) || world.editors.length >= OWN_LIMITS.editors) return;
      add.value = "";
      void patch(world, { editors: [...world.editors, name] });
    });
    chips.hidden = world.editors.length === 0;
    adder = add;
    return el("div", "group", {}, el("p", "group-name", {}, "Builders"), chips, add);
  }

  function fill(): void {
    const world = store.world;
    if (!world) return;
    const owner = store.role === "owner";
    // Adding one builder after another: the field keeps the keys through the redraw.
    const adding = adder !== null && document.activeElement === adder;
    adder = null;
    const fact = (...parts: (Node | string)[]): HTMLElement => el("span", "with-icon", {}, ...parts);

    const copy = iconButton("copy", "Copy address", { press: () => void navigator.clipboard.writeText(`${location.origin}/w/${world.id}`).then(() => ctx.toast("Copied"), fail) });
    top.replaceChildren(el("div", "address", {}, el("span", "", {}, `${location.host}/w/${world.id}`), copy));
    if (owner) {
      const seen = seg([{ value: "private", label: "Private", icon: "lock" }, { value: "public", label: "Public", icon: "eye" }], world.visibility, (visibility) => void patch(world, { visibility }), "Who sees it");
      seen.dataset.fill = "";
      top.append(seen, builders(world));
      if (adding) (adder as HTMLInputElement | null)?.focus();
    }

    const back = el("button", "btn", { type: "button" }, icon("home", 16), "Everyone");
    back.addEventListener("click", () => go(ctx, null));
    const more = el("button", "btn", { type: "button" }, icon("cube", 16), "Worlds");
    more.addEventListener("click", () => hooks.open());
    const foot = el("div", "world-foot", {}, back, more);
    const facts = el("div", "meta", {}, fact(cap(world.kind)), fact(cap(world.size)), fact(`${world.width} × ${world.length} × ${world.height}`));
    if (!owner) facts.prepend(fact(icon(world.visibility === "public" ? "eye" : "lock", 13), cap(world.visibility)));
    about.replaceChildren(facts, foot);
    if (!owner) return;

    let timer = 0;
    const change: WorldPatch = {};
    const later = (): void => {
      clearTimeout(timer);
      timer = window.setTimeout(() => { const sent = { ...change }; delete change.name; delete change.about; void patchWorld(world.id, sent).then((answer) => { store.world = answer.world; say("world"); }, fail); }, SAVE_AFTER_MS);
    };
    const name = words(world.name, (v) => { if (v.trim()) { change.name = v.trim(); later(); } }, { maxlength: String(OWN_LIMITS.name), "aria-label": "Name", placeholder: "Name", "data-typing": "" });
    const line = words(world.about, (v) => { change.about = v.trim(); later(); }, { maxlength: String(OWN_LIMITS.about), "aria-label": "About", placeholder: "About", "data-typing": "" });
    about.prepend(el("div", "group", {}, el("p", "group-name", {}, "Name"), name, line));

    const bin = iconButton("bin", "Remove", { className: "btn-quiet btn-danger" });
    let armed = 0;
    bin.addEventListener("click", () => {
      // Asked once: the first press arms it, the second removes.
      if (!armed) {
        bin.dataset.armed = "";
        bin.setAttribute("aria-label", "Remove for good");
        armed = window.setTimeout(() => { armed = 0; delete bin.dataset.armed; bin.setAttribute("aria-label", "Remove"); }, ARMED_MS);
        ctx.toast("Press again to remove", ARMED_MS);
        return;
      }
      clearTimeout(armed);
      void removeWorld(world.id).then(() => go(ctx, null), fail);
    });
    foot.append(bin);
  }

  // Who is inside: the person first, then everyone the world shows.
  let drawn: string | null = null;
  const drawPeople = (): void => {
    const me = use.net?.account() ?? null;
    const others = [...(use.net?.people().values() ?? [])];
    const all = [...(me && inside() > others.length ? [{ id: "me", name: me.name, look: ctx.me.look }] : []), ...others.map((p) => ({ id: p.id, name: p.name, look: p.look }))];
    const key = all.map((p) => `${p.id}|${p.name}|${p.look}`).join("\n");
    if (key === drawn) return;
    drawn = key;
    people.replaceChildren(...all.map((p) => el("div", "row", {}, face(isSpecies(p.look) ? p.look : speciesFor(p.name)), el("span", "row-title", {}, p.name))));
    peopleGroup.hidden = all.length === 0;
  };

  // The record changed. Whoever is typing in a field here is left to it: what they type is what will be kept.
  subscribe((what) => { if (what === "world" && !(document.activeElement instanceof HTMLElement && "typing" in document.activeElement.dataset && slot.contains(document.activeElement))) fill(); });
  ctx.on("tell", (told) => { if (told.type === "ready" || told.type === "people" || told.type === "person" || told.type === "gone") drawPeople(); });
  ctx.on("net", drawPeople);
  ctx.on("look", () => { drawn = null; drawPeople(); });
  drawPeople();
}
