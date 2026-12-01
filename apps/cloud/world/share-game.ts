// The Game mode of the Share tab. A game is a published thing people are in together (plan/34-publishing.md): the
// person picks one of their own here, and the library (games.ts) has all of them and the way to a new one. In a
// world someone built no published thing stands, so games are shared from the world everyone shares.
import type { Ctx } from "./ctx.ts";
import { all, choose, chosen, onShelf, readShelf } from "./game-shelf.ts";
import type { Game } from "./games-data.ts";
import { hooks, init as library } from "./games.ts";
import { picture } from "./inspector.ts";
import { el } from "./parts.ts";
import { button } from "./share-dom.ts";

export type { Game } from "./games-data.ts";
export { countOf } from "./games-data.ts";
export { openTable } from "./game-table.ts";

/** Games shown in the tab itself. The library has the rest. */
const SHOWN = 4;

export function gamePicker(ctx: Ctx, changed: () => void): { root: HTMLElement; chosen(): Game | null; refresh(): void } {
  if (ctx.own) return { root: el("div", "stack", {}, el("p", "empty", {}, "Shared from Everyone")), chosen: () => null, refresh: () => undefined };

  library(ctx);
  const rows = el("div", "list share-games");
  const open = button("btn btn-wide", { icon: "game", text: "Library", press: () => hooks.open() });
  const root = el("div", "stack", {}, rows, open);

  const draw = (): void => {
    const pick = chosen();
    const games = all();
    // The chosen one is always in sight, then the newest.
    const shown = [...(pick ? [pick] : []), ...games.filter((g) => g.id !== pick?.id)].slice(0, SHOWN);
    rows.replaceChildren(...shown.map((game) => {
      const row = el("button", "row share-game", { type: "button", "aria-pressed": String(game.id === pick?.id) }, picture(game, 18), el("span", "share-title", {}, game.title));
      row.addEventListener("click", () => choose(game.id));
      return row;
    }));
    rows.hidden = shown.length === 0;
  };
  onShelf(() => { draw(); changed(); });
  draw();
  return { root, chosen, refresh: () => void readShelf(ctx).catch(() => undefined) };
}
