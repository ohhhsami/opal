import type { WorldProgress } from "@egg/schema/own-world";
// The page's calls to the network, and its words with Egg when it is shown inside Egg.
import type { CellRange, WorldHit, WorldMeta, WorldStream } from "@egg/schema/world";
import type { WorldPostRead } from "@egg/schema/world-posts";
import { nameNow } from "./guest-name.ts";

// Opened inside Egg, the owner's visiting session comes in the address, after the #, and is taken out of it at once.
const hash = new URLSearchParams(location.hash.slice(1));
export const token = hash.get("t");
export const inEgg = hash.has("egg");
if (token) history.replaceState(null, "", location.pathname + location.search);

/** A world of someone's own, when that is what the address names. */
export const own = /^\/w\/([a-z2-7]{16})\/?$/.exec(location.pathname)?.[1] ?? null;

async function get<T>(path: string, ms = 12_000): Promise<T> {
  const res = await fetch(path, { headers: token ? { authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `The world answered ${res.status}`);
  return res.json() as Promise<T>;
}

export const getMeta = (): Promise<WorldMeta> => get<WorldMeta>("/world/meta");
export const getStream = (c: CellRange): Promise<WorldStream> => get<WorldStream>(`/world/stream?x0=${c.x0}&x1=${c.x1}&z0=${c.z0}&z1=${c.z1}`, 20_000);
export const search = (q: string): Promise<{ hits: WorldHit[] }> => get<{ hits: WorldHit[] }>(`/world/search?q=${encodeURIComponent(q)}`);
/** A helper's post and the replies under it (plan/49-world-posts.md). */
export const getPost = (id: string): Promise<WorldPostRead> => get<WorldPostRead>(`/world/post?id=${encodeURIComponent(id)}`);
/** The room's socket: the shared world's, or the world of someone's own this page shows. `from` is where in the shared world the visitor came from. */
export function socketUrl(room?: number): string {
  const query = new URLSearchParams(token ? { t: token } : {});
  const from = new URLSearchParams(location.search);
  if (!own && room) query.set("room", String(room));
  for (const key of ["x", "y", "z"]) if (own && from.has(key)) query.set(key, from.get(key)!);
  // Heard only from a guest: a signed-in person is called by their account.
  query.set("n", nameNow());
  const text = query.toString();
  return `${location.origin.replace(/^http/, "ws")}${own ? `/worlds/${own}/socket` : "/world/socket"}${text ? `?${text}` : ""}`;
}
/** A thing's picture. The stamp is in the address, so a new picture is a new address. */
export const thumbUrl = (id: string, stamp: string): string | null => (stamp ? `/s/${id}/thumb?v=${stamp}` : null);

/** What the page asks of Egg. Outside Egg none of these go anywhere, and the caller does the web's own thing. */
export type ToEgg =
  | { type: "egg:sign-in"; world?: string }
  /** `room`: the table to open it at, for a game shared in the world. */
  | { type: "egg:open"; id: string; title: string; room?: string }
  /**
   * Ask Opal for something: a game to play together, a world. `context` is what it must know and the
   * person did not type. With `thread`, Egg says back how it is going (FromEgg) until the hatchling is done.
   */
  | { type: "egg:ask"; text: string; context?: string; thread?: string; requestId?: string; gameBuild?: boolean }
  | { type: "egg:game-builds"; n: number; thread?: string }
  /** Words said to someone simulated (plan/51-personality.md). Egg answers with `egg:npc-said` and the same `n`. */
  | { type: "egg:npc-say"; n: number; ref: string; name: string; text: string; turns: NpcTurn[] }
  | { type: "egg:watch-world"; thread: string }
  | { type: "egg:world-ready" }
  /** Whether the world shown is a private one: Opal's own Posts control stays out of those (plan/49-world-posts.md). */
  | { type: "egg:world-visibility"; private: boolean }
  /** Whether Opal's Posts button goes off the screen now (away.ts), Opal having said where it lies with `egg:posts-at`. */
  | { type: "egg:posts-away"; away: boolean; moving: boolean };
/** One line of a talk with someone simulated: the person's, or its own. */
export type NpcTurn = { who: "you" | "it"; text: string };
export const tellEgg = (message: ToEgg): void => { if (inEgg) parent.postMessage(message, "*"); };

/**
 * What Egg says back about something asked with a `thread`: that it was asked, that the hatchling is at work and on
 * what, what it has said since, and that it is done. `said` is everything it said in the thread so far, oldest first.
 */
export type FromEgg = { type: "egg:thread"; thread: string; requestId?: string; progress?: WorldProgress; state: "asked" | "working" | "idle" | "failed"; line?: string | null; said?: { id: string; text: string; at: string }[]; error?: string };
/** Hears what Egg says back. Only Egg, the window this page is shown in, is listened to. */
export function onEgg(fn: (message: FromEgg) => void): void {
  if (!inEgg) return;
  addEventListener("message", (e) => {
    if (e.source !== parent) return;
    const m = e.data as FromEgg | null;
    if (m && m.type === "egg:thread" && typeof m.thread === "string") fn(m);
  });
}

const npcAsks = new Map<number, { done: (text: string) => void; failed: (e: Error) => void }>();
let npcAsked = 0;
if (inEgg) addEventListener("message", (e) => {
  const m = e.data as { type?: string; n?: number; text?: string; error?: string } | null;
  if (e.source !== parent || m?.type !== "egg:npc-said" || typeof m.n !== "number") return;
  const ask = npcAsks.get(m.n);
  npcAsks.delete(m.n);
  if (typeof m.text === "string" && m.text) ask?.done(m.text);
  else ask?.failed(new Error(typeof m.error === "string" && m.error ? m.error : "No answer"));
});
/** What someone simulated answers, written by Egg's own model (plan/51-personality.md). Only inside Egg. */
export function askNpc(ask: { ref: string; name: string; text: string; turns: NpcTurn[] }): Promise<string> {
  if (!inEgg) return Promise.reject(new Error("No answer"));
  const n = (npcAsked += 1);
  return new Promise<string>((done, failed) => {
    npcAsks.set(n, { done, failed });
    setTimeout(() => { if (npcAsks.delete(n)) failed(new Error("No answer")); }, 40_000);
    tellEgg({ type: "egg:npc-say", n, ...ask });
  });
}
