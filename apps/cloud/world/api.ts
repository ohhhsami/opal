// The page's calls to the network, and its words with Egg when it is shown inside Egg.
import type { CellRange, WorldHit, WorldMeta, WorldStream } from "@egg/schema/world";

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
  const text = query.toString();
  return `${location.origin.replace(/^http/, "ws")}${own ? `/worlds/${own}/socket` : "/world/socket"}${text ? `?${text}` : ""}`;
}
/** A thing's picture. The stamp is in the address, so a new picture is a new address. */
export const thumbUrl = (id: string, stamp: string): string | null => (stamp ? `/s/${id}/thumb?v=${stamp}` : null);

/** What the page asks of Egg. Outside Egg none of these go anywhere, and the caller does the web's own thing. */
export type ToEgg =
  | { type: "egg:sign-in" }
  | { type: "egg:open"; id: string; title: string }
  /** Ask the first hatchling for something: a game to play together, a world. */
  | { type: "egg:ask"; text: string }
  | { type: "egg:world-ready" };
export const tellEgg = (message: ToEgg): void => { if (inEgg) parent.postMessage(message, "*"); };
