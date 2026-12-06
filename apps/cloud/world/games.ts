// The game library (plan/35-world.md): a field, and under it the person's own games, each with its picture, title,
// what it is about and Share. Inside Opal a second list beside it has the threads games are made in; a thread's
// conversation with Opal is a pop-up (game-thread.ts), and so is a new game. On the web it says where games are
// made, and offers only what works there. The lists are always in the panel, top left: its Games tab in the shared
// world, and in a built world the panel's Games page, opened from Share's Game kind.
import type { GameBuild } from "@egg/schema/world";
import type { Ctx } from "./ctx.ts";
import { all, chosen, choose, onShelf, readShelf, shareGame, sharing } from "./game-shelf.ts";
import { gameLibraryBuilds } from "./game-library-builds.ts";
import { createThread, opalMark } from "./game-thread.ts";
import type { Game } from "./games-data.ts";
import { picture } from "./inspector.ts";
import { ownPanel } from "./own/panel.ts";
import { el, icon, iconButton } from "./parts.ts";
import { createPopup } from "./popup.ts";
import { onChange as onShares, signedIn } from "./shares.ts";

/** What the Share tab presses. Set when this part comes up. */
export const hooks = { open: (): void => undefined };

type Mode = "games" | "threads";
const working = (b: GameBuild): boolean => !!b.elapsed || ["Asked", "Queued", "Making", "Checking"].includes(b.status);

let up = false;

/** Comes up once: with the page, or the first time anything that opens it does. */
export function init(ctx: Ctx): void {
  if (up) return;
  up = true;
  const panel = ctx.use.panel;
  let mode: Mode = "games";
  let loaded = false;
  let query = "";

  const find = el("input", "", { type: "search", "aria-label": "Search games", autocomplete: "off", spellcheck: "false", maxlength: "96" });
  const anew = iconButton("add", "New game", { className: "btn-primary" });
  const top = el("div", "owned-top", {}, el("label", "search-field", {}, icon("search", 16), find), anew);
  const tabs = { games: el("button", "seg-one", { type: "button", role: "radio" }, "Games"), threads: el("button", "seg-one", { type: "button", role: "radio" }, "Threads") };
  const modes = el("div", "seg owned-modes", { role: "radiogroup", "aria-label": "Games", "data-fill": "" }, tabs.games, tabs.threads);
  const list = el("div", "owned-list");
  const view = el("div", "owned games-view", {}, top, modes, list);

  // Where the lists stand: the panel's Games tab, or in a built world the panel's Games page.
  const sheet = ctx.own ? ownPanel().page("Games", { closed: () => watch() }) : null;
  if (sheet) sheet.body.append(view); else panel.slot("games").append(view);
  const inSight = (): boolean => (sheet ? sheet.shown() : panel.tab() === "games");
  // The conversation a game is made in.
  const talk = createPopup(ctx, "New game", { kind: "games", closed: () => watch() });

  const shelfTimers = new Set<number>();
  const stopShelfTimers = (): void => {
    for (const timer of shelfTimers) clearTimeout(timer);
    shelfTimers.clear();
  };
  const share = (game: Game): void => {
    if (!shareGame(ctx, game)) return;
    talk.close();
    sheet?.close();
    panel.show("share");
  };

  let publications = "";
  let picked = "";
  let tracking = new Set<string>();
  /** A game came of a thread and the list has not been looked at since. */
  let ready = false;
  const builds = ctx.inEgg ? gameLibraryBuilds(() => {
    const saved = builds?.all() ?? [];
    const busy = saved.filter(working);
    if (saved.some((b) => tracking.has(b.id) && b.status === "Published") && !inSight()) ready = true;
    tracking = new Set(busy.map((b) => b.id));
    draw();
    if (!inSight() && !talk.shown()) return;
    const next = JSON.stringify(saved.filter((b) => b.site).map((b) => [b.id, b.site, b.status]));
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
  const thread = builds ? createThread((text) => builds.send(text), share) : null;
  if (thread) talk.body.append(thread.root);
  /** The builds are asked after while a list or a conversation is in sight. */
  function watch(): void {
    const on = inSight() || talk.shown();
    builds?.visible(on);
    if (!on) stopShelfTimers();
  }
  function openThread(id?: string): void {
    if (!thread || !builds) return;
    picked = "";
    builds.open(id);
    talk.open();
    watch();
    draw();
    thread.focus();
  }

  /** Three cards fanned out, the top one a game: what stands where there is nothing yet. */
  const art = (): HTMLElement => el("div", "games-art", { "aria-hidden": "true" }, el("span", "games-art-card"), el("span", "games-art-card"), el("span", "games-art-card", {}, icon("game", 30)));
  /** Where games are made, for whoever is not there: one line with Opal's mark. */
  const where = (): HTMLElement => el("p", "games-where", {}, opalMark(), "Made in Opal");
  const has = (words: string): boolean => words.toLowerCase().includes(query.toLowerCase());
  const none = (): HTMLElement => el("p", "empty", {}, "Nothing by that name");
  // A game and the thread it came of name each other: the game's row has its thread, the thread's row its game.
  const threadOf = (game: Game): GameBuild | undefined => builds?.all().find((b) => b.site === game.id);
  const gameOf = (b: GameBuild): Game | undefined => (b.site ? all().find((g) => g.id === b.site) : undefined);

  function gameRow(game: Game): HTMLElement {
    const live = sharing(game.id);
    const go = iconButton(live ? "open" : "share", live ? "Open" : "Share", { className: "btn" });
    go.addEventListener("click", (e) => { e.stopPropagation(); share(game); });
    const facts = el("span", "row-text", {}, el("span", "row-title", {}, game.title));
    if (game.about) facts.append(el("span", "games-about", {}, game.about));
    if (live) facts.append(el("span", "pill", { "data-state": "live" }, icon("together", 12), String(live.seated ?? 0)));
    const made = thread && signedIn(ctx) ? threadOf(game) : undefined;
    if (made) {
      const from = el("button", "game-link", { type: "button", "aria-label": `Thread: ${made.title}` }, icon("thread", 13), el("span", "", {}, made.title));
      from.addEventListener("click", (e) => { e.stopPropagation(); openThread(made.id); });
      facts.append(from);
    }
    const one = el("div", "row result game-row", { role: "option", tabindex: "0", "aria-selected": String(chosen()?.id === game.id), "data-game": game.id }, picture(game, 22), facts, go);
    if (chosen()?.id === game.id) one.dataset.active = "";
    const pick = (): void => choose(game.id);
    one.addEventListener("click", pick);
    one.addEventListener("keydown", (e) => { if (e.target === one && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pick(); } });
    return one;
  }
  function games(): HTMLElement[] {
    if (!signedIn(ctx)) {
      const enter = el("button", "btn-primary", { type: "button" }, "Sign in");
      enter.addEventListener("click", () => panel.signIn());
      return [el("div", "games-empty", {}, art(), enter)];
    }
    const mine = all();
    if (!loaded && mine.length === 0) return [el("div", "games-empty", { "aria-busy": "true" }, art())];
    if (mine.length === 0) {
      // Nothing yet. In Opal the way to the first one is the middle of the list; on the web, where they are made.
      const first = el("button", "btn-primary", { type: "button" }, icon("wand", 16), "New game");
      first.addEventListener("click", () => openThread());
      return [el("div", "games-empty", {}, art(), thread ? first : where())];
    }
    const found = mine.filter((g) => has(g.title) || has(g.about ?? ""));
    if (!found.length) return [none()];
    return [el("div", "list", { role: "listbox", "aria-label": "Games" }, ...found.map(gameRow)), ...(ctx.inEgg ? [] : [where()])];
  }
  function threads(): HTMLElement[] {
    const saved = builds?.all() ?? [];
    const rows = saved.filter((b) => has(b.title)).map((b) => {
      // With its game made, the row carries the game's picture and name; until then, where the work stands.
      const game = gameOf(b);
      const sub = game
        ? el("span", "game-link", {}, icon("game", 13), el("span", "", {}, [game.title, working(b) || b.status === "Published" ? "" : b.status].filter(Boolean).join(" · ")))
        : el("span", "row-sub", {}, [b.status, b.activity].filter(Boolean).join(" · "));
      const row = el("button", "row game-build-row", { type: "button", "data-build": b.id }, game ? picture(game, 14) : el("span", "world-tile", {}, icon("thread", 16)),
        el("span", "row-text", {}, el("span", "row-title", {}, b.title), sub));
      if (working(b)) row.append(el("span", "pill", { "data-state": "starting" }, b.elapsed || b.status));
      row.addEventListener("click", () => openThread(b.id));
      return row;
    });
    const parts: HTMLElement[] = rows.length ? [el("div", "list", { "aria-label": "Game threads" }, ...rows)] : [saved.length ? none() : el("p", "empty", {}, "No threads yet")];
    if (builds?.error()) parts.push(el("p", "row-sub", { role: "status" }, builds.error()));
    return parts;
  }

  function draw(): void {
    // Threads and a new game are Opal's, for whoever is signed in. Anyone else has the one list.
    const making = !!thread && signedIn(ctx);
    if (!making) mode = "games";
    top.hidden = !signedIn(ctx);
    anew.hidden = modes.hidden = !making;
    for (const [id, button] of Object.entries(tabs)) button.setAttribute("aria-checked", String(id === mode));
    tabs.threads.toggleAttribute("data-mark", tracking.size > 0 && mode !== "threads");
    find.placeholder = mode === "threads" ? "Search threads" : "Search games";
    panel.mark("games", (tracking.size > 0 || ready) && !inSight());

    const at = document.activeElement instanceof HTMLElement && list.contains(document.activeElement) ? document.activeElement.closest<HTMLElement>("[data-build], [data-game]") : null;
    list.replaceChildren(...(mode === "threads" ? threads() : games()));
    if (at) list.querySelector<HTMLElement>(at.dataset.build ? `[data-build="${CSS.escape(at.dataset.build)}"]` : `[data-game="${CSS.escape(at.dataset.game!)}"]`)?.focus({ preventScroll: true });

    if (!talk.shown() || !thread || !builds) return;
    const build = builds.current();
    talk.name(build?.title ?? "New game");
    const game = all().find((g) => g.id === build?.site);
    thread.draw(builds.selected(), build, game);
    if (game && picked !== game.id) { picked = game.id; choose(game.id); }
  }
  const set = (next: Mode): void => { mode = next; draw(); };
  tabs.games.addEventListener("click", () => set("games"));
  tabs.threads.addEventListener("click", () => set("threads"));
  find.addEventListener("input", () => { query = find.value.trim(); draw(); });
  anew.addEventListener("click", () => openThread());

  const read = (): void => void readShelf(ctx).catch(() => undefined).finally(() => { loaded = true; draw(); });
  /** The lists have come into sight: what was new in them has been seen, and they are read again. */
  const come = (): void => { ready = false; watch(); draw(); read(); };
  if (sheet) hooks.open = (): void => { sheet.open(); come(); };
  else {
    hooks.open = (): void => panel.show("games");
    // Any tab's change may be this one's going: the builds are asked after only while it shows.
    ctx.on("tab", ({ tab }) => { if (tab === "games") come(); else watch(); });
  }
  onShelf(draw);
  onShares(draw);
  ctx.on("tell", (m) => { if (m.type === "ready" && (inSight() || talk.shown())) read(); else if (m.type === "ready") draw(); });
  draw();
}
