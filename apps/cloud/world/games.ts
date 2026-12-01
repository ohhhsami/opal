// The game library (plan/35-world.md): a sheet with the person's own games, each with its picture, title, what it
// is about and Share. Inside Egg it is also where a new one is made, as a conversation with the first hatchling
// (game-thread.ts). On the web it says where games are made, and offers only what works there. Opened from the
// panel's foot and from the Share tab's Game mode.
import type { Ctx } from "./ctx.ts";
import { all, chosen, choose, onShelf, readShelf, shareGame, sharing } from "./game-shelf.ts";
import { createThread, eggMark } from "./game-thread.ts";
import type { Game } from "./games-data.ts";
import { picture } from "./inspector.ts";
import { el, icon, iconButton } from "./parts.ts";
import { onChange as onShares, signedIn } from "./shares.ts";

/** What the panel and the Share tab press. Set when this part comes up. */
export const hooks = { open: (): void => undefined };

type View = "library" | "thread";

/** The row at the foot of the panel that opens the library, made as the panel makes its own. */
export function gamesRow(ctx: Ctx): HTMLElement {
  const row = el("button", "row panel-worlds", { type: "button" }, icon("game", 18), el("span", "row-title", {}, "Games"), icon("back", 14));
  row.addEventListener("click", () => { init(ctx); hooks.open(); });
  return row;
}

let up = false;

/** Comes up once, the first time anything that opens it does. A world someone built has no library: nothing stands there to share. */
export function init(ctx: Ctx): void {
  if (ctx.own || up) return;
  up = true;
  let view: View = "library";
  let loaded = false;

  const title = el("h2", "sheet-title", {}, "Games");
  const back = iconButton("back", "Games");
  const anew = iconButton("add", "New game");
  const make = el("button", "btn", { type: "button" }, icon("wand", 16), el("span", "", {}, "New game"));
  const shut = iconButton("close", "Close");
  const body = el("div", "sheet-body");
  const sheet = el("section", "sheet games-sheet", { role: "dialog", "aria-modal": "true", "aria-label": "Games" }, el("header", "sheet-head games-head", {}, back, title, make, anew, shut), body);
  const backdrop = el("div", "backdrop", {}, sheet);
  backdrop.hidden = true;
  ctx.ui.append(backdrop);

  const close = (): void => { backdrop.hidden = true; ctx.canvas.focus({ preventScroll: true }); };
  shut.addEventListener("click", close);
  backdrop.addEventListener("pointerdown", (e) => { if (e.target === backdrop) close(); });
  ctx.onEscape(() => { if (backdrop.hidden) return false; close(); return true; });
  // With the sheet open, keys typed into it stay in it: the person does not fly off behind it.
  sheet.addEventListener("keydown", (e) => { if (e.key !== "Escape") e.stopPropagation(); });

  const share = (game: Game): void => {
    if (!shareGame(ctx, game)) return;
    close();
    ctx.use.panel.show("share");
  };
  const thread = ctx.inEgg ? createThread(ctx, share) : null;

  /** Three cards fanned out, the top one a game: what stands where there is nothing yet. */
  const art = (): HTMLElement => el("div", "games-art", { "aria-hidden": "true" }, el("span", "games-art-card"), el("span", "games-art-card"), el("span", "games-art-card", {}, icon("game", 30)));
  /** Where games are made, for whoever is not there: one line with Egg's mark. */
  const where = (): HTMLElement => el("p", "games-where", {}, eggMark(), "Made in Egg");

  function tile(game: Game): HTMLElement {
    const live = sharing(game.id);
    const go = el("button", "btn-primary", { type: "button" }, icon(live ? "open" : "share", 16), el("span", "", {}, live ? "Open" : "Share"));
    go.addEventListener("click", (e) => { e.stopPropagation(); share(game); });
    const facts = el("span", "row-text", {}, el("span", "row-title", {}, game.title));
    if (game.about) facts.append(el("span", "games-about", {}, game.about));
    if (live) facts.append(el("span", "pill", { "data-state": "live" }, icon("together", 12), String(live.seated ?? 0)));
    const one = el("div", "games-tile", { role: "option", tabindex: "0", "aria-selected": String(chosen()?.id === game.id) }, picture(game, 26), facts, go);
    const pick = (): void => choose(game.id);
    one.addEventListener("click", pick);
    one.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    return one;
  }

  function library(): HTMLElement[] {
    if (!signedIn(ctx)) {
      const enter = el("button", "btn-primary", { type: "button" }, "Sign in");
      enter.addEventListener("click", () => ctx.use.panel.signIn());
      return [el("div", "games-empty", {}, art(), enter)];
    }
    const games = all();
    if (!loaded && games.length === 0) return [el("div", "games-empty", { "aria-busy": "true" }, art())];
    if (games.length === 0) {
      // Nothing yet. In Egg the way to the first one is the middle of the sheet; on the web, where they are made.
      const first = el("button", "btn-primary", { type: "button" }, icon("wand", 16), el("span", "", {}, "New game"));
      first.addEventListener("click", () => show("thread"));
      return [el("div", "games-empty", {}, art(), ctx.inEgg ? first : where())];
    }
    return [el("div", "games-grid", { role: "listbox", "aria-label": "Games" }, ...games.map(tile)), ...(ctx.inEgg ? [] : [where()])];
  }

  function draw(): void {
    if (backdrop.hidden) return;
    const making = view === "thread" && !!thread;
    title.textContent = making ? "New game" : "Games";
    back.hidden = !making;
    anew.hidden = !making || !thread!.started();
    make.hidden = making || !thread || !signedIn(ctx) || all().length === 0;
    if (making) { if (body.firstChild !== thread!.root) body.replaceChildren(thread!.root); return; }
    body.replaceChildren(...library());
  }
  function show(next: View): void {
    view = next === "thread" && thread ? "thread" : "library";
    draw();
    if (view === "thread") thread!.focus();
  }
  back.addEventListener("click", () => show("library"));
  make.addEventListener("click", () => show("thread"));
  anew.addEventListener("click", () => { thread?.anew(); draw(); });

  const read = (): void => void readShelf(ctx).catch(() => undefined).finally(() => { loaded = true; draw(); });
  hooks.open = (): void => {
    backdrop.hidden = false;
    // Coming back to a game that is being made is coming back to its thread.
    view = thread?.started() && view === "thread" ? "thread" : "library";
    draw();
    read();
  };
  onShelf(draw);
  onShares(draw);
  ctx.on("tell", (m) => { if (m.type === "ready" && !backdrop.hidden) read(); });
}
