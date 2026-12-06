import type { Ctx } from "../ctx.ts";
import { el, icon, iconButton } from "../parts.ts";
import { patchWorld, type WorldPatch } from "./api.ts";
import { row, toggle } from "./form.ts";
import { readWorld } from "./scene.ts";
import { store, subscribe } from "./store.ts";

export function multiplayer(ctx: Ctx) {
  const button = el("button", "btn", { type: "button" });
  // In Share it stands with the kinds, a tile across the top of them (share-panel.ts takes it there).
  const share = el("button", "tile share-invite", { type: "button", "aria-label": "Invite to world" }, icon("together", 16), el("span", "", {}, "Invite"));
  const close = iconButton("close", "Close multiplayer");
  const body = el("div", "sheet-body");
  const sheet = el("section", "sheet", { role: "dialog", "aria-modal": "true", "aria-label": "Multiplayer" },
    el("header", "sheet-head", {}, el("h2", "sheet-title", {}, "Multiplayer"), close), body);
  const backdrop = el("div", "backdrop", {}, sheet);
  backdrop.hidden = button.hidden = share.hidden = true;
  ctx.ui.append(backdrop);
  let opener = button;
  let busy = false;
  const shut = () => { backdrop.hidden = true; opener.focus(); };
  close.onclick = shut;
  backdrop.onpointerdown = e => { if (e.target === backdrop) shut(); };
  ctx.onEscape(() => { if (backdrop.hidden) return false; shut(); return true; });
  sheet.onkeydown = e => { if (e.key !== "Escape") e.stopPropagation(); };

  async function patch(change: WorldPatch) {
    if (busy) return;
    busy = true;
    body.inert = true;
    try { await patchWorld(ctx.own!, change); await readWorld(); }
    catch (e) { ctx.toast((e as Error).message); }
    finally { busy = false; body.inert = false; draw(); }
  }

  function member(name: string, current?: "play" | "edit") {
    const controls = (["play", "edit", "remove"] as const).map(access => {
      const label = access === "remove" ? current ? "Remove" : "Decline" : access === "edit" ? "Edit" : "Play";
      const choice = el("button", "btn", { type: "button", "aria-label": label + " · " + name }, label);
      choice.disabled = current === access;
      choice.onclick = () => void patch({ member: { name, access } });
      return choice;
    });
    return row(name, ...controls);
  }

  function draw() {
    const world = store.world;
    button.hidden = share.hidden = !world || world.visibility !== "private";
    if (button.hidden) { backdrop.hidden = true; return; }
    const pending = store.waiting.length;
    button.replaceChildren(icon("together", 16), pending ? 'Multiplayer (' + pending + ')' : "Multiplayer");
    if (backdrop.hidden || !world) return;
    const address = el("input", "", { readonly: "", value: location.origin + "/w/" + world.id, "aria-label": "Invite link" });
    const copy = iconButton("copy", "Copy invite link", { press: () => void navigator.clipboard.writeText(address.value).then(
      () => ctx.toast("Copied"), () => { address.focus(); address.select(); }) });
    const previous = body.querySelector<HTMLInputElement>('[aria-label="Invite account"]');
    const restoreFocus = previous === document.activeElement;
    body.replaceChildren(el("div", "address", {}, address, copy));
    if (store.role !== "owner") return;
    body.append(row("Require approval", toggle(!!world.approval, approval => void patch({ approval }), "Require approval")));
    const name = el("input", "field", { placeholder: "Account name", "aria-label": "Invite account", maxlength: "40" });
    const add = (access: "play" | "edit") => {
      const label = access === "play" ? "Allow play" : "Allow editing";
      const control = el("button", "btn", { type: "button" }, label);
      control.onclick = () => {
        if (name.value.trim()) void patch({ member: { name: name.value.trim(), access } });
        else name.focus();
      };
      return control;
    };
    body.append(el("div", "group", {}, name, el("div", "own-control", {}, add("play"), add("edit"))));
    if (previous && !busy) name.value = previous.value;
    if (restoreFocus) name.focus();
    if (pending) body.append(el("p", "group-name", {}, "Waiting"), ...store.waiting.map(name => member(name)));
    const roster = new Map<string, "play" | "edit">();
    for (const name of world.players ?? []) roster.set(name, "play");
    for (const name of world.editors) roster.set(name, "edit");
    if (roster.size) body.append(el("p", "group-name", {}, "Access"), ...[...roster].map(([name, access]) => member(name, access)));
  }
  for (const trigger of [button, share]) trigger.onclick = () => {
    opener = trigger;
    backdrop.hidden = false;
    draw();
    close.focus();
  };
  subscribe(what => { if (what === "world") draw(); });
  return { button, share };
}
