import type { WorldProgress } from "@egg/schema/own-world";
// The page's calls to the network, and its words with Egg when it is shown inside Egg.
import type { CellRange, WorldHit, WorldMeta, WorldStream } from "@egg/schema/world";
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
/** The room's socket: the shared world's, or the world of someone's own this page shows. `from` is where in the shared world the visitor came from. */
export function socketUrl(): string {
  const query = new URLSearchParams(token ? { t: token } : {});
  const from = new URLSearchParams(location.search);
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
  | { type: "egg:watch-world"; thread: string }
  | { type: "egg:world-ready" };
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
