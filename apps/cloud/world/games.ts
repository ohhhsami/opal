// The game library (plan/35-world.md): a sheet with the person's own games, each with its picture, title, what it
// is about and Share. Inside Egg it is also where a new one is made, as a conversation with Opal
// (game-thread.ts). On the web it says where games are made, and offers only what works there. Opened from the
// dock's rail and from Share's Game kind.
import type { Ctx } from "./ctx.ts";
import { all, chosen, choose, onShelf, readShelf, shareGame, sharing } from "./game-shelf.ts";
import { gameLibraryBuilds } from "./game-library-builds.ts";
import { createThread, opalMark } from "./game-thread.ts";
import type { Game } from "./games-data.ts";
import { picture } from "./inspector.ts";
import { el, icon, iconButton } from "./parts.ts";
import { onChange as onShares, signedIn } from "./shares.ts";

/** What the panel and the Share tab press. Set when this part comes up. */
export const hooks = { open: (): void => undefined };

type View = "library" | "thread";

/** The button in the dock's rail that opens the library. A dot on it while a game is being made or has just come. */
export function gamesButton(ctx: Ctx): HTMLButtonElement {
  const button = el("button", "seg-one", { type: "button", "aria-label": "Games", "aria-haspopup": "dialog" }, icon("game", 18));
  hint = (words) => {
    button.toggleAttribute("data-mark", !!words);
    if (words) button.dataset.tip = `Games · ${words}`;
    else delete button.dataset.tip;
  };
  init(ctx);
  button.addEventListener("click", () => hooks.open());
  return button;
}

let up = false;
/** Says on the dock's button what is going on with the games being made. Nothing: nothing is. */
let hint: (words: string) => void = () => undefined;

/** Comes up once, the first time anything that opens it does. */
export function init(ctx: Ctx): void {
  if (up) return;
  up = true;
  let view: View = "library";
  let loaded = false;

  const title = el("h2", "sheet-title", {}, "Games");
  const back = iconButton("back", "Games");
  const anew = iconButton("add", "New game");
  const make = el("button", "btn", { type: "button" }, icon("wand", 16), "New game");
  const shut = iconButton("close", "Close");
  const body = el("div", "sheet-body");
  const sheet = el("section", "sheet games-sheet", { role: "dialog", "aria-modal": "true", "aria-label": "Games" }, el("header", "sheet-head games-head", {}, back, title, make, anew, shut), body);
  const backdrop = el("div", "backdrop games-backdrop", {}, sheet);
  backdrop.hidden = true;
  ctx.ui.append(backdrop);

  const shelfTimers = new Set<number>();
  const stopShelfTimers = (): void => {
    for (const timer of shelfTimers) clearTimeout(timer);
    shelfTimers.clear();
  };
  const close = (): void => {
    stopShelfTimers();
    backdrop.hidden = true;
    builds?.visible(false);
    ctx.canvas.focus({ preventScroll: true });
  };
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
  let publications = "";
  let picked = "";
  let tracking = new Set<string>();
  let ready = "";
  const builds = ctx.inEgg ? gameLibraryBuilds(() => {
    const allBuilds = builds?.all() ?? [];
    const working = allBuilds.filter(b => b.elapsed || ["Asked", "Queued", "Making", "Checking"].includes(b.status));
    const finished = allBuilds.find(b => tracking.has(b.id) && b.status === "Published");
    if (finished) ready = "Game ready";
    tracking = new Set(working.map(b => b.id));
    hint(working.length > 1 ? `${working.length} building` : working[0]?.status ?? ready);
    draw();
    if (backdrop.hidden) return;
    const next = JSON.stringify(builds?.all().filter(b => b.site).map(b => [b.id, b.site, b.status]));
    if (next === publications) return;
    publications = next;
    stopShelfTimers();
    if (next === "[]") return;
    // The shelf entry and its thumbnail can arrive after the publish receipt.
    for (const ms of [0, 1500, 6000, 15000]) {
      const timer = window.setTimeout(() => {
        shelfTimers.delete(timer);
        void readShelf(ctx, true).catch(() => undefined);
      }, ms);
      shelfTimers.add(timer);
    }
  }) : null;
  const thread = builds ? createThread(text => builds.send(text), share) : null;
  function openBuild(id?: string): void {
    picked = "";
    builds?.open(id);
    show("thread");
  }

  /** Three cards fanned out, the top one a game: what stands where there is nothing yet. */
  const art = (): HTMLElement => el("div", "games-art", { "aria-hidden": "true" }, el("span", "games-art-card"), el("span", "games-art-card"), el("span", "games-art-card", {}, icon("game", 30)));
  /** Where games are made, for whoever is not there: one line with Egg's mark. */
  const where = (): HTMLElement => el("p", "games-where", {}, opalMark(), "Made in Opal");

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
    const saved = builds?.all() ?? [];
    const rows = saved.map(b => {
      const row = el("button", "row game-build-row", { type: "button", "data-build": b.id }, icon("game", 18),
        el("span", "row-text", {}, el("span", "row-title", {}, b.title), el("span", "row-sub", {}, [b.status, b.activity].filter(Boolean).join(" · "))));
      row.addEventListener("click", () => openBuild(b.id));
      return row;
    });
    const history = rows.length ? [el("div", "list", { "aria-label": "Game builds" }, ...rows)] : [];
    if (builds?.error()) history.push(el("p", "row-sub", { role: "status" }, builds.error()));
    if (!signedIn(ctx)) {
      const enter = el("button", "btn-primary", { type: "button" }, "Sign in");
      enter.addEventListener("click", () => ctx.use.panel.signIn());
      return [...history, el("div", "games-empty", {}, art(), enter)];
    }
    const games = all();
    if (!loaded && games.length === 0 && !rows.length) return [el("div", "games-empty", { "aria-busy": "true" }, art())];
    if (games.length === 0 && rows.length) return history;
    if (games.length === 0) {
      // Nothing yet. In Egg the way to the first one is the middle of the sheet; on the web, where they are made.
      const first = el("button", "btn-primary", { type: "button" }, icon("wand", 16), "New game");
      first.addEventListener("click", () => openBuild());
      return [...history, el("div", "games-empty", {}, art(), ctx.inEgg ? first : where())];
    }
    return [...history, el("div", "games-grid", { role: "listbox", "aria-label": "Games" }, ...games.map(tile)), ...(ctx.inEgg ? [] : [where()])];
  }

  function draw(): void {
    if (backdrop.hidden) return;
    const making = view === "thread" && !!thread;
    const build = builds?.current();
    title.textContent = making ? build?.title ?? "New game" : "Games";
    sheet.toggleAttribute("data-thread", making);
    back.hidden = !making;
    anew.hidden = !making || !build;
    make.hidden = making || !thread || !signedIn(ctx) || (!all().length && !builds?.all().length);
    if (making && thread && builds) {
      if (body.firstChild !== thread.root) body.replaceChildren(thread.root);
      const game = all().find(g => g.id === build?.site);
      thread.draw(builds.selected(), build, game);
      if (game && picked !== game.id) { picked = game.id; choose(game.id); }
      return;
    }
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.build : undefined;
    body.replaceChildren(...library());
    if (focused) body.querySelector<HTMLElement>(`[data-build="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }
  function show(next: View): void {
    view = next === "thread" && thread ? "thread" : "library";
    draw();
    if (view === "thread") thread!.focus();
  }
  back.addEventListener("click", () => show("library"));
  make.addEventListener("click", () => openBuild());
  anew.addEventListener("click", () => openBuild());

  const read = (): void => void readShelf(ctx).catch(() => undefined).finally(() => { loaded = true; draw(); });
  hooks.open = (): void => {
    backdrop.hidden = false;
    ready = "";
    if (!tracking.size) hint("");
    view = "library";
    builds?.visible(true);
    draw();
    read();
  };
  onShelf(draw);
  onShares(draw);
  ctx.on("tell", (m) => { if (m.type === "ready" && !backdrop.hidden) read(); });
}
