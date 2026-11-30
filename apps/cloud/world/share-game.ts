// The Game mode of the Share tab. A game is a published thing people are in together (plan/34-publishing.md): the
// person picks one of their own. Inside Egg they can also ask the first hatchling for a new one. No model is called here.
import { tellEgg } from "./api.ts";
import type { Ctx } from "./ctx.ts";
import { picture } from "./inspector.ts";
import { el } from "./panel.ts";
import { button, field } from "./share-dom.ts";

export type Game = { id: string; title: string; thumb: string; kind: "site" | "document"; together: boolean };

const ASK = "Make a game people play together in a browser, and publish it for everyone. ";
const AGAIN_MS = 10_000;
/** One page of the public list, newest first. */
const MOST = 24;

export function gamePicker(ctx: Ctx, changed: () => void): { root: HTMLElement; chosen(): Game | null; refresh(): void } {
  const rows = el("div", "list share-games");
  const root = el("div", "stack", {}, rows);
  let games: Game[] = [];
  let pick = "";
  let readAt = 0;
  let readFor = "";

  const draw = (): void => {
    rows.replaceChildren(...games.map((game) => {
      const row = el("button", "row share-game", { type: "button", "aria-pressed": String(game.id === pick) }, picture(game, 18), el("span", "share-title", {}, game.title));
      if (game.id === pick) row.dataset.active = "";
      row.addEventListener("click", () => { pick = game.id; draw(); changed(); });
      return row;
    }));
    if (!games.length) rows.append(el("p", "empty", {}, "Nothing yet"));
  };

  /** Reads the person's own public things that are together. Not more often than it is worth. */
  const refresh = (): void => {
    const name = ctx.use.net.account()?.name ?? "";
    if (!name || (name === readFor && Date.now() - readAt < AGAIN_MS)) return;
    readFor = name;
    readAt = Date.now();
    void fetch(`/sites?owner=${encodeURIComponent(name)}`, { signal: AbortSignal.timeout(12_000) })
      .then((res) => (res.ok ? (res.json() as Promise<{ sites?: Game[] }>) : { sites: [] }))
      .then(({ sites }) => {
        games = (sites ?? []).filter((s) => s.together).slice(0, MOST).map((s) => ({ id: s.id, title: s.title, thumb: s.thumb ?? "", kind: s.kind, together: true }));
        if (!games.some((g) => g.id === pick)) pick = games.length === 1 ? games[0]!.id : "";
        draw();
        changed();
      })
      .catch(() => { readAt = 0; });
  };

  if (ctx.inEgg) {
    const what = field("A game to make", 240);
    const go = button("btn", { icon: "wand", label: "New game" });
    go.type = "submit";
    const form = el("form", "share-launch", {}, what, go);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = what.value.trim();
      if (!text) return;
      tellEgg({ type: "egg:ask", text: ASK + text });
      what.value = "";
      ctx.toast("Asked");
    });
    root.append(form);
  }
  draw();
  return { root, chosen: () => games.find((g) => g.id === pick) ?? null, refresh };
}
