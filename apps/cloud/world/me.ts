// The person's creature and name open the body picker (plan/37-creatures.md). Choosing wears the creature here
// and keeps it with the account. A guest sees Egg's list and can change their name.
import { creatureOf } from "@egg/schema/world";
import type { FiguresMine } from "@egg/schema/world";
import { inEgg } from "./api.ts";
import type { Ctx } from "./ctx.ts";
import { creatureName, packOf, refFor } from "./creatures.ts";
import { eggCreatureThumbnail, packs, watchPickerPortraits } from "./egg.ts";
import { pickDocFile, saveDoc, saveModel } from "./figure-files.ts";
import { createFigureMake } from "./figure-make.ts";
import { addFigure, figureDoc, isMine, keepLook, loadMine, myFigures, onMine, putFigure, removeFigure } from "./figures.ts";
import { seg, toggle } from "./own/form.ts";
import { rename } from "./guest.ts";
import { el, icon, iconButton } from "./parts.ts";

const KEY = "egg-world-look";
type PackName = "Built-in" | "Yours";
const thumbnail = (ref: string) => figureDoc(ref)?.thumbnail ?? eggCreatureThumbnail(ref, "/_egg/creature-thumbnails");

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
  let lastPicture: string | undefined;
  const shown = (): string => refFor(ctx.me.look, who);
  const draw = (): void => {
    const ref = shown();
    const src = thumbnail(ref);
    if (lastPicture !== src) {
      picture.replaceChildren(...(src ? [el("img", "", { src, alt: "", decoding: "async", draggable: "false" })] : []));
      lastPicture = src;
    }
    chip.setAttribute("aria-label", `Creature: ${creatureName(ref)}`);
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

  let tab: PackName = packOf(shown());
  const grid = el("div", "creature-picker-grid", { role: "group", "aria-label": tab });
  const find = el("input", "field creature-picker-find", { type: "search", "aria-label": "Find a creature", placeholder: "Find" });
  const bar = el("div", "picker-bar");
  const body = el("div", "creature-picker-body");
  const shut = iconButton("close", "Close", { press: () => dialog.close() });
  const head = el("header", "creature-picker-head", {}, el("h2", "", {}, "Choose a body"), shut);
  const dialog = el("dialog", "creature-picker", { closedby: "any", "aria-label": "Choose a body" }, head, body);
  ctx.ui.append(dialog);
  dialog.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape" && !e.isComposing) { e.preventDefault(); dialog.close(); }
  });
  let stopPortraits: (() => void) | undefined;
  /** The Make field, once opened, stays open while the picker is. */
  let makeOpen = false;
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    stopPortraits?.();
    grid.replaceChildren();
    makeOpen = false;
    chip.setAttribute("aria-expanded", "false");
  });
  const choose = (look: string): void => {
    wear(ctx, look);
    if (tab !== "Yours") {
      dialog.close();
      ctx.canvas.focus({ preventScroll: true });
    } else {
      for (const tile of grid.querySelectorAll<HTMLButtonElement>("[data-look]")) tile.setAttribute("aria-pressed", String(tile.dataset.look === look));
      drawBar(look);
    }
  };
  const fail = (e: unknown): void => ctx.toast((e as Error).message);

  const tile = (ref: string, now: string): HTMLButtonElement => {
    const name = creatureName(ref);
    const preview = el("span", "creature-picker-preview", { "data-portrait": ref, "data-portrait-state": "pending", "aria-hidden": "true" });
    const one = el("button", "creature-picker-choice", { type: "button", title: name, "aria-pressed": String(ref === now), "data-look": ref }, preview, el("span", "creature-picker-name", {}, name));
    one.addEventListener("click", () => choose(ref));
    return one;
  };
  const action = (name: "add" | "upload" | "wand", label: string, press: () => void): HTMLButtonElement => {
    const one = el("button", "creature-picker-choice picker-add", { type: "button" }, el("span", "creature-picker-preview", {}, icon(name, 22)), el("span", "", {}, label));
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
    if (!dialog.open) return;
    const now = shown();
    const all = packs();
    // Egg's list is one list; here, where a person picks who they are, its figures come before its animals.
    const brought = all.find((p) => p.name === "Built-in")!.creatures;
    const refs = tab === "Yours" ? myFigures().map((d) => `own:${d.id}`) : [...brought.filter((c) => c.from === "figure"), ...brought.filter((c) => c.from !== "figure")].map((c) => c.ref);
    const query = find.value.trim().toLowerCase();
    const tiles: HTMLElement[] = refs.filter((ref) => !query || creatureName(ref).toLowerCase().includes(query)).map((ref) => tile(ref, now));
    if (query && !tiles.length) tiles.push(el("p", "creature-picker-empty", {}, "No matching creatures"));
    if (tab === "Yours") {
      tiles.push(action("upload", "File", () => void pickDocFile().then((doc) => doc && addFigure(doc).then((made) => choose(`own:${made.id}`))).catch(fail)));
      if (inEgg) tiles.push(action("wand", "Make", () => { makeOpen = !makeOpen; showMaker(); if (makeOpen) maker.focus(); }));
    }
    stopPortraits?.();
    grid.replaceChildren(...tiles);
    grid.setAttribute("aria-label", tab);
    stopPortraits = watchPickerPortraits(grid, thumbnail);
    drawBar(tab === "Yours" ? now : "");
    showMaker();
  }

  // Make: a conversation with Opal, inside Egg only (figure-make.ts). What is kept there is worn here.
  const worn = (got: FiguresMine): boolean => {
    const came = isMine(got.look) && got.look !== before;
    if (came && got.look !== ctx.me.look) wear(ctx, got.look, false);
    if (came) before = got.look;
    render();
    return came;
  };
  let before = "";
  const maker = createFigureMake({ toast: (text) => ctx.toast(text), kept: worn });
  const making = maker.root;
  making.hidden = true;
  // What is worn when it is asked for is what the figure that comes is told apart from.
  making.addEventListener("submit", () => { before = ctx.me.look; }, true);
  const showMaker = () => { making.hidden = tab !== "Yours" || !(makeOpen || maker.started()); };
  onMine(() => { draw(); if (tab === "Yours") render(); });
  find.addEventListener("input", () => { grid.scrollTop = 0; render(); });

  const open = (): void => {
    tab = packOf(shown());
    if (tab === "Yours" && (!signed || !isMine(shown()))) tab = "Built-in";
    find.value = "";
    grid.scrollTop = 0;
    const track = seg<PackName>([{ value: "Built-in", label: "Built-in" }, { value: "Yours", label: "Yours" }], tab, (next) => {
      if (tab === next) return;
      tab = next;
      find.value = "";
      grid.scrollTop = 0;
      render();
    }, "Pack");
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
    body.replaceChildren(naming, el("div", "creature-picker-tools", {}, track, find), grid, bar, making);
    dialog.showModal();
    chip.setAttribute("aria-expanded", "true");
    render();
    if (signed) void loadMine().catch(() => undefined);
  };
  chip.addEventListener("click", open);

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
