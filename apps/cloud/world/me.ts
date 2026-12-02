// The chip at the top of the panel that shows the person's creature and name, and the choice of creature it opens:
// a tab for each pack (Egg, Monsters, Yours) on one track (plan/37-creatures.md). Choosing sets `ctx.me.look`, keeps
// it in this browser and with the account, and tells the other parts with the `look` event. A guest has Egg's list
// only, and their name over it to change.
import { creatureOf } from "@egg/schema/world";
import { inEgg, onEgg, tellEgg } from "./api.ts";
import type { Ctx } from "./ctx.ts";
import { creatureName, face, packOf, paint, refFor } from "./creatures.ts";
import { packs } from "./egg.ts";
import { pickDocFile, saveDoc, saveModel } from "./figure-files.ts";
import { addFigure, isMine, keepLook, loadMine, myFigures, onMine, putFigure, removeFigure } from "./figures.ts";
import { seg, toggle } from "./own/form.ts";
import { rename } from "./guest.ts";
import { el, icon, iconButton } from "./parts.ts";

const KEY = "egg-world-look";
type PackName = "Egg" | "Yours";
/** While a figure is being made, the account's figures are read this often, so it shows the moment it is kept. */
const MAKING_MS = 6000;
/** What the first hatchling is told, besides what the person typed. */
const MAKE_BRIEF = "Make a figure for me to wear in the world: a creature document in the outline look (plan/37-creatures.md, plan/38-figure-look.md). Keep it as my figure on the network and wear it.";

function stored(): string {
  try { return creatureOf(localStorage.getItem(KEY)); } catch { return ""; }
}
function store(look: string): void {
  try { localStorage.setItem(KEY, look); } catch { /* kept for this visit only */ }
}

/** Wears a creature: kept in this browser and, when `keep`, with the account; the other parts hear of it. */
export function wear(ctx: Ctx, look: string, keep = true): void {
  ctx.me.look = look;
  store(look);
  if (keep && !ctx.use.net.guest()) keepLook(look);
  ctx.emit("look", { look });
}

export function createMe(ctx: Ctx): { chip: HTMLButtonElement; name(value: string, signed: boolean): void } {
  const picture = el("span", "face");
  const words = el("span", "me-name");
  const chip = el("button", "me", { type: "button", "aria-haspopup": "dialog", "aria-expanded": "false" }, picture, words);
  let who = "";
  let signed = false;
  const shown = (): string => refFor(ctx.me.look, who);
  const draw = (): void => {
    paint(picture, shown(), who);
    chip.setAttribute("aria-label", `Creature: ${creatureName(shown())}`);
  };

  // What was chosen before is who the person is from the start. The others hear of it once they are all up.
  const kept = stored();
  if (kept) {
    ctx.me.look = kept;
    queueMicrotask(() => ctx.emit("look", { look: kept }));
  }
  ctx.on("look", draw);

  // Signed in, the account's figures are read, and the look kept with it follows the person here from elsewhere.
  let synced = false;
  const sync = (): void => {
    if (synced) return;
    synced = true;
    void loadMine().then((got) => {
      if (got.look && got.look !== ctx.me.look) wear(ctx, got.look, false);
      else if (!got.look && ctx.me.look) keepLook(ctx.me.look);
    }, () => { synced = false; });
  };

  let pop: HTMLElement | null = null;
  let tab: PackName = packOf(shown());
  const grid = el("div", "picker-grid", { role: "group", "aria-label": "Creature" });
  const bar = el("div", "picker-bar");
  const making = el("form", "picker-make");
  /** The Make field, once opened, stays open while the picker is. */
  let makeOpen = false;
  const close = (): void => {
    if (!pop) return;
    pop.remove();
    pop = null;
    makeOpen = false;
    chip.setAttribute("aria-expanded", "false");
  };
  const choose = (look: string): void => {
    wear(ctx, look);
    if (tab !== "Yours") {
      close();
      ctx.canvas.focus({ preventScroll: true });
    } else render();
  };
  const fail = (e: unknown): void => ctx.toast((e as Error).message);

  const tile = (ref: string, now: string): HTMLButtonElement => {
    const one = el("button", "picker-one", { type: "button", "aria-pressed": String(ref === now) }, face(ref), el("span", "", {}, creatureName(ref)));
    one.addEventListener("click", () => choose(ref));
    return one;
  };
  const action = (name: "add" | "upload" | "wand", label: string, press: () => void): HTMLButtonElement => {
    const one = el("button", "picker-one picker-add", { type: "button" }, el("span", "face", {}, icon(name, 20)), el("span", "", {}, label));
    one.addEventListener("click", press);
    return one;
  };

  /** What a made figure of the person's can be told: let others take it, save it, remove it. */
  function drawBar(now: string): void {
    const doc = isMine(now) ? myFigures().find((d) => `own:${d.id}` === now) : null;
    bar.hidden = !doc;
    if (!doc) return bar.replaceChildren();
    const open = toggle(doc.open, (on) => void putFigure({ ...doc, open: on }).then(render, fail), "Open");
    const remove = iconButton("bin", "Remove", { press: () => void removeFigure(doc.id).then(() => { if (ctx.me.look === now) wear(ctx, ""); render(); }, fail) });
    bar.replaceChildren(
      el("label", "picker-open", {}, open, el("span", "", {}, "Open")),
      iconButton("download", "Save", { press: () => saveDoc(doc) }),
      iconButton("cube", "Model", { press: () => void saveModel(doc, doc.name).catch(fail) }),
      remove,
    );
  }

  function render(): void {
    if (!pop) return;
    const now = shown();
    const all = packs();
    // Egg's list is one list; here, where a person picks who they are, its figures come before its animals.
    const brought = all.find((p) => p.name === "Egg")!.creatures;
    const refs = tab === "Yours" ? myFigures().map((d) => `own:${d.id}`) : [...brought.filter((c) => c.from === "figure"), ...brought.filter((c) => c.from !== "figure")].map((c) => c.ref);
    const tiles = refs.map((ref) => tile(ref, now));
    if (tab === "Yours") {
      tiles.push(action("upload", "File", () => void pickDocFile().then((doc) => doc && addFigure(doc).then((made) => choose(`own:${made.id}`))).catch(fail)));
      if (inEgg) tiles.push(action("wand", "Make", () => { makeOpen = !makeOpen; render(); if (makeOpen) field.focus(); }));
    }
    grid.replaceChildren(...tiles);
    grid.dataset.pack = tab;
    drawBar(tab === "Yours" ? now : "");
    making.hidden = tab !== "Yours" || !makeOpen;
  }

  // Make: one field, what it should be. The first hatchling makes it, inside Egg only.
  const field = el("input", "field", { type: "text", maxlength: "300", placeholder: "What should it be", "aria-label": "What should it be", enterkeyhint: "send" });
  const send = iconButton("send", "Make", { className: "btn-primary" });
  send.type = "submit";
  const state = el("span", "pill");
  state.hidden = true;
  making.append(field, send, state);
  making.hidden = true;
  let thread = "";
  let polling = 0;
  const stopPolling = (): void => { clearInterval(polling); polling = 0; };
  making.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = field.value.trim();
    if (!text) return;
    thread = `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    tellEgg({ type: "egg:ask", text, context: MAKE_BRIEF, thread });
    field.value = "";
    state.hidden = false;
    state.textContent = "Asked";
    stopPolling();
    polling = window.setInterval(() => void loadMine(true).catch(() => undefined), MAKING_MS);
  });
  onEgg((m) => {
    if (m.thread !== thread) return;
    state.hidden = m.state === "idle";
    state.textContent = m.state === "failed" ? "Not made" : m.state === "asked" ? "Asked" : "Making";
    if (m.state === "failed") { stopPolling(); if (m.error) ctx.toast(m.error); }
    if (m.state === "idle") {
      stopPolling();
      void loadMine(true).then((got) => { if (got.look && got.look !== ctx.me.look) wear(ctx, got.look, false); render(); }).catch(() => undefined);
    }
  });
  onMine(render);

  const open = (): void => {
    tab = packOf(shown());
    if (tab === "Yours" && (!signed || !isMine(shown()))) tab = "Egg";
    const track = seg<PackName>([{ value: "Egg", label: "Egg" }, { value: "Yours", label: "Yours" }], tab, (next) => { tab = next; render(); }, "Pack");
    track.dataset.fill = "";
    track.classList.add("picker-packs");
    // A guest's own figures would be kept with an account they do not have: they see Egg's list, under their name.
    track.hidden = !signed;
    const naming = el("form", "picker-name");
    if (!signed) {
      const field = el("input", "field", { type: "text", maxlength: "40", value: who, "aria-label": "Name", autocomplete: "nickname", enterkeyhint: "done", spellcheck: "false" });
      naming.append(field);
      // Enter lets go of the field, which keeps the name.
      naming.addEventListener("submit", (e) => { e.preventDefault(); field.blur(); });
      field.addEventListener("change", () => rename(ctx, field.value));
    } else naming.hidden = true;
    pop = el("div", "picker glass", { role: "dialog", "aria-label": "Creature" }, naming, track, grid, bar, making);
    // Under the head of the panel the chip is in, edge to edge with it. A small window lays it along the bottom instead (panel.css).
    const r = chip.getBoundingClientRect();
    const left = chip.closest(".panel")?.getBoundingClientRect().left ?? r.left;
    pop.style.setProperty("--x", `${Math.round(Math.max(8, Math.min(innerWidth - 348, left)))}px`);
    pop.style.setProperty("--y", `${Math.round(r.bottom + 10)}px`);
    ctx.ui.append(pop);
    chip.setAttribute("aria-expanded", "true");
    render();
    if (signed) void loadMine().then(render, () => undefined);
    (grid.querySelector<HTMLElement>('[aria-pressed="true"]') ?? track.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
  };
  chip.addEventListener("click", () => (pop ? close() : open()));
  addEventListener("pointerdown", (e) => { if (pop && e.target instanceof Node && !pop.contains(e.target) && !chip.contains(e.target)) close(); }, true);
  ctx.onEscape(() => { if (!pop) return false; close(); chip.focus({ preventScroll: true }); return true; });

  draw();
  return {
    chip,
    name(value, account) {
      who = value;
      signed = account;
      words.textContent = value;
      draw();
      if (value && account) sync();
    },
  };
}
