// Games, as the page reasons about them (plan/35-world.md): which of a person's published things are games, what a
// hatchling is asked for when a new one is wanted, what a thread of that asking holds, and which game came of it.
// Pure: no page, no network.
import type { Share } from "@egg/schema/world";

/** A game is a published thing people are in together. */
export type Game = { id: string; title: string; about: string; thumb: string; kind: "site" | "document"; together: boolean; updatedAt: string };
type Listed = { id: string; title: string; about?: string; thumb?: string; kind: "site" | "document"; together: boolean; updatedAt?: string };

/** A person's public things that are games, the newest first. */
export function gamesOf(sites: readonly Listed[]): Game[] {
  return sites.filter((s) => s.together && s.kind === "site")
    .map((s) => ({ id: s.id, title: s.title, about: s.about ?? "", thumb: s.thumb ?? "", kind: s.kind, together: true, updatedAt: s.updatedAt ?? "" }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.title.localeCompare(b.title));
}

/** What was online when a game was asked for: each thing and when it last changed. */
export type Before = Record<string, string>;
export const beforeOf = (games: readonly Game[]): Before => Object.fromEntries(games.map((g) => [g.id, g.updatedAt]));
/** The game that came of the asking: one that was not there, else one that changed since. */
export function madeSince(before: Before, now: readonly Game[]): Game | null {
  return now.find((g) => !(g.id in before)) ?? now.find((g) => g.updatedAt > (before[g.id] ?? "")) ?? null;
}

/**
 * What the hatchling must know and the person did not type. It says exactly what a game is here, so what comes
 * back can be shared: people at one table, one shared state, online for everyone under the topic games.
 */
export const GAME_BRIEF = [
  "This was asked from the game library in the world (Everyone). The owner wants a game they can share there.",
  "Build it as a website (load the design-a-website skill) for 2 or more people in a browser, each on their own screen.",
  "Everything the players must agree on lives in egg.room.state (the board, whose turn it is, the score, who sits where), so everyone at a table sees the same game and someone who joins late sees it as it is. Use await egg.room.move([{key,before,after}]) for a move, with one key per square and checkOnly conditions for the turn. The room returns whether it accepted the move. Use egg.room.send for moments that are not kept.",
  "Each share of the game in the world is a table of its own with its own egg.room.state, starting empty: the game must begin from an empty state and offer a way to play again.",
  "Give each player a seat: a key in the state per seat, claimed with the player's id ((await egg.user())?.id, else egg.room.me) and shown with their name, with a way to leave a seat. Anyone without a seat watches. A viewer (egg.room.role is \"view\") only watches.",
  "In the site manifest set together to true, login to none, and topics that include \"games\" beside one or two words for what kind of game it is.",
  "When it works, publish it for everyone: the publish tool with public: true, and new: true unless this is a change to a game already online (then replaces: its id).",
  "Then say in one short line that it is online, and its title. Do not ask before building: decide the rules yourself and say what you chose.",
].join(" ");
export const GAME_FOLLOW = "This continues the game being made from the game library in the world. If the game changes, publish it again (replaces: its id) and say in one short line that it is online.";

/** The turn sent to Egg: the person's own words as the request, and the brief as what goes with it. */
export function askOf(typed: string, first: boolean): { text: string; context: string } {
  const words = typed.trim().replace(/\s+/g, " ").slice(0, 600);
  return first ? { text: `Make a game: ${words}`, context: GAME_BRIEF } : { text: words, context: GAME_FOLLOW };
}

export type Line = { id: string; who: "you" | "hatchling"; text: string; at: string };
/**
 * One asking, as a conversation. `state`: nothing sent yet, sent and waiting on Egg, the hatchling at work, at
 * rest, or Egg could not pass it on. `doing` is what the hatchling is on now. `made` is the game that came of it.
 */
export type Thread = { id: string; lines: Line[]; state: "new" | "asked" | "working" | "idle" | "failed"; doing: string; before: Before; made: string; error: string };
export const newThread = (id: string, before: Before): Thread => ({ id, lines: [], state: "new", doing: "", before, made: "", error: "" });

const LINES_MOST = 60;
const byTime = (a: Line, b: Line): number => a.at.localeCompare(b.at);

/** The person said something in the thread. */
export function saidHere(thread: Thread, text: string, at: string): Thread {
  const line: Line = { id: `you-${thread.lines.length}-${at}`, who: "you", text, at };
  return { ...thread, lines: [...thread.lines, line].sort(byTime).slice(-LINES_MOST), state: "asked", doing: "", error: "" };
}

/** What Egg said back about this thread. What the hatchling said replaces what was held of it: Egg sends all of it. */
export function heard(thread: Thread, m: { thread: string; state: "asked" | "working" | "idle" | "failed"; line?: string | null; said?: { id: string; text: string; at: string }[]; error?: string }): Thread {
  if (m.thread !== thread.id) return thread;
  const theirs: Line[] = (m.said ?? []).filter((s) => s.text.trim()).map((s) => ({ id: s.id, who: "hatchling", text: s.text, at: s.at }));
  const lines = m.said ? [...thread.lines.filter((l) => l.who === "you"), ...theirs].sort(byTime).slice(-LINES_MOST) : thread.lines;
  return { ...thread, lines, state: m.state, doing: m.state === "working" ? (m.line ?? "").slice(0, 80) : "", error: m.state === "failed" ? (m.error ?? "").slice(0, 120) : "" };
}

/** A game above its host: how many are at its table. Anything else: how many are given it, of how many may be. */
export const countOf = (share: Pick<Share, "kind" | "viewers" | "max" | "seated">): string => (share.kind === "game" ? String(share.seated ?? 0) : `${share.viewers}/${share.max}`);
