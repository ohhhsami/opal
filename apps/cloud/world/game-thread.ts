// Making a game, as a conversation (plan/35-world.md). The person says what they want; the page hands it to Egg,
// which asks Opal and says back how it is going and what the hatchling says. The person may answer in
// the same thread. When the game is online it shows here, chosen and ready to share. No model is called from here:
// outside Egg there is no thread at all.
import { onEgg, tellEgg } from "./api.ts";
import type { Ctx } from "./ctx.ts";
import { all, choose, readShelf } from "./game-shelf.ts";
import { askOf, beforeOf, heard, madeSince, newThread, saidHere, type Game, type Thread } from "./games-data.ts";
import { picture } from "./inspector.ts";
import { el, icon, iconButton } from "./parts.ts";

const KEY = "egg-world-game-thread";
/** While a game is being made the person's games are read this often, so it shows the moment it is online. */
const LOOK_MS = 4000;
/** Its picture is taken after it is published: looked for again this long after the hatchling is done. */
const AFTER_MS = [1500, 6000, 15_000];
/** The Opal mark. The page's own drawing. */
export const OPAL_MARK = '<svg viewBox="0 0 20 20" width="1em" height="1em" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6 8a4.5 4.5 0 0 1 3-2.3" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.2"/></svg>';
export function opalMark(): HTMLSpanElement {
  const mark = el("span", "egg-mark");
  mark.innerHTML = OPAL_MARK;
  return mark;
}

const fresh = (): Thread => newThread(`g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, beforeOf(all()));
function kept(): Thread {
  try {
    const thread = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Thread | null;
    if (thread && typeof thread.id === "string" && Array.isArray(thread.lines)) return thread;
  } catch { /* Nothing kept, or it cannot be read: a new thread. */ }
  return fresh();
}

/** The thread's view inside the game library. `share` shares the game that was made. */
export function createThread(ctx: Ctx, share: (game: Game) => void): { root: HTMLElement; focus(): void; started(): boolean; anew(): void } {
  let thread = kept();
  let looking = 0;

  const lines = el("div", "games-lines", { role: "log", "aria-live": "polite" });
  const now = el("div", "games-now");
  const say = el("textarea", "field games-say-field", { rows: "2", maxlength: "600", placeholder: "A game about…", "aria-label": "Message" });
  const send = iconButton("send", "Send", { className: "btn-primary" });
  send.type = "submit";
  const form = el("form", "games-say", {}, say, send);
  const root = el("div", "games-thread", {}, lines, now, form);

  const keep = (): void => { try { sessionStorage.setItem(KEY, JSON.stringify(thread)); } catch { /* Not kept: it lasts as long as the page. */ } };
  const made = (): Game | null => all().find((g) => g.id === thread.made) ?? null;
  const busy = (): boolean => thread.state === "asked" || thread.state === "working";

  function draw(): void {
    lines.replaceChildren(...thread.lines.map((line) => {
      const words = el("p", "games-words", {}, line.text);
      return el("div", "games-line", { "data-who": line.who }, ...(line.who === "hatchling" ? [opalMark(), words] : [words]));
    }));
    lines.hidden = thread.lines.length === 0;
    lines.scrollTop = lines.scrollHeight;

    const parts: HTMLElement[] = [];
    if (busy()) parts.push(el("div", "games-making", {}, el("span", "pill", { "data-state": "starting" }, thread.state === "asked" ? "Asked" : "Making"), el("span", "row-sub", {}, thread.doing)));
    if (thread.state === "failed") parts.push(el("div", "games-making", {}, el("span", "pill", { "data-state": "offline" }, "Not sent"), el("span", "row-sub", {}, thread.error)));
    const game = made();
    if (game) {
      const go = el("button", "btn-primary", { type: "button" }, icon("share", 16), el("span", "", {}, "Share"));
      go.addEventListener("click", () => share(game));
      parts.push(el("div", "card games-made", {}, picture(game, 22), el("span", "row-text", {}, el("span", "row-title", {}, game.title), el("span", "pill", { "data-state": "live" }, "Online")), go));
    }
    now.replaceChildren(...parts);
    now.hidden = parts.length === 0;
    send.disabled = !say.value.trim();
    say.placeholder = thread.lines.length ? "Reply" : "A game about…";
  }

  /** Reads the person's games and sees whether the one asked for has come. */
  const look = async (): Promise<void> => {
    const games = await readShelf(ctx, true).catch(() => all());
    const game = madeSince(thread.before, games);
    if (game && (game.id !== thread.made || !made()?.thumb)) {
      thread = { ...thread, made: game.id };
      choose(game.id);
      keep();
    }
    draw();
  };
  const watch = (): void => {
    clearInterval(looking);
    if (busy()) looking = window.setInterval(() => { if (busy()) void look(); else clearInterval(looking); }, LOOK_MS);
  };

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const typed = say.value.trim();
    if (!typed) return;
    const ask = askOf(typed, thread.lines.length === 0);
    // What is online now is what the game that comes is told apart from.
    thread = { ...saidHere(thread, typed, new Date().toISOString()), before: beforeOf(all()) };
    tellEgg({ type: "egg:ask", text: ask.text, context: ask.context, thread: thread.id });
    say.value = "";
    keep();
    draw();
    watch();
  });
  say.addEventListener("input", () => { send.disabled = !say.value.trim(); });
  say.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
    if (e.key === "Escape") { e.stopPropagation(); say.blur(); }
  });

  onEgg((m) => {
    if (m.thread !== thread.id) return;
    const was = thread.state;
    thread = heard(thread, m);
    keep();
    draw();
    if (m.state === "idle" && was !== "idle") { void look(); for (const ms of AFTER_MS) setTimeout(() => void look(), ms); }
    watch();
  });

  draw();
  watch();
  return {
    root,
    focus: () => say.focus(),
    started: () => thread.lines.length > 0,
    anew: () => { thread = fresh(); keep(); draw(); watch(); say.focus(); },
  };
}
