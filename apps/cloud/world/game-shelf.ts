// The person's own games, as this page holds them: read from the public list, one of them chosen, and the way a
// game is shared and its table opened. The Share tab's Game mode and the game library both stand on this.
import type { Share } from "@egg/schema/world";
import type { Ctx } from "./ctx.ts";
import { gamesOf, type Game } from "./games-data.ts";
import { openTable } from "./game-table.ts";
import * as join from "./share-join.ts";
import { mine, signedIn, start, starting } from "./shares.ts";

const AGAIN_MS = 10_000;
/** Pages of the public list read for one person: 24 things a page. */
const PAGES = 4;

let games: Game[] = [];
let pick = "";
let readFor = "";
let readAt = 0;
let reading: Promise<Game[]> | null = null;
const listeners: (() => void)[] = [];
const changed = (): void => { for (const fn of listeners) fn(); };

export const all = (): Game[] => games;
export const chosen = (): Game | null => games.find((g) => g.id === pick) ?? null;
/** Never read, or read for someone else. */
export const unread = (ctx: Ctx): boolean => readFor !== (ctx.use.net.account()?.name ?? "");
export const onShelf = (fn: () => void): void => void listeners.push(fn);
export function choose(id: string): void {
  if (pick === id) return;
  pick = id;
  changed();
}

/** Reads the person's own public things that are games. Not more often than it is worth, unless `now`. */
export function readShelf(ctx: Ctx, now = false): Promise<Game[]> {
  const name = ctx.use.net.account()?.name ?? "";
  if (!name) { games = []; pick = ""; readFor = ""; changed(); return Promise.resolve(games); }
  if (reading) return reading;
  if (!now && name === readFor && Date.now() - readAt < AGAIN_MS) return Promise.resolve(games);
  const read = async (): Promise<Game[]> => {
    const sites: Parameters<typeof gamesOf>[0][number][] = [];
    for (let page = 0, cursor: string | null = null; page < PAGES; page += 1) {
      const res: Response = await fetch(`/sites?owner=${encodeURIComponent(name)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { cache: "no-store", signal: AbortSignal.timeout(12_000) });
      if (!res.ok) break;
      const body = (await res.json()) as { sites?: typeof sites; cursor?: string | null };
      sites.push(...(body.sites ?? []));
      cursor = body.cursor ?? null;
      if (!cursor) break;
    }
    games = gamesOf(sites);
    readFor = name;
    readAt = Date.now();
    if (!games.some((g) => g.id === pick)) pick = games.length === 1 ? games[0]!.id : "";
    changed();
    return games;
  };
  reading = read().finally(() => { reading = null; });
  return reading;
}

/** The share of this game the person has up now, if they do. */
export const sharing = (id: string): Share | null => mine().find((s) => s.kind === "game" && s.thing?.id === id) ?? null;

/**
 * Shares a game where the person stands, as the Share tab would: inside someone's circle it asks them first.
 * A game already shared is opened at its table. Returns whether anything was begun.
 */
export function shareGame(ctx: Ctx, game: Game): boolean {
  if (!signedIn(ctx)) { ctx.use.panel.signIn(); return false; }
  if (!ctx.use.net.connected()) { ctx.toast("Offline"); return false; }
  const up = sharing(game.id);
  if (up) { openTable(ctx, up); return true; }
  if (join.waiting() || starting()) return false;
  choose(game.id);
  if (join.mustAsk()) { join.ask(ctx, "game"); return true; }
  return start(ctx, "game", { thing: game.id, anchor: join.near()?.id });
}
