// A copy of Opal with no cloud of its own, on the shared worker (plan/50-shared-reach.md). It has a hub of its
// own, named by its id, so no copy can reach another's chat apps, apps or messages.
// A copy starts with chat apps and apps. Its first authenticated request binds it to that Opal account.
import { COPY_ID, COPY_KEY, copyId, OWN_CHANNELS } from "@egg/schema";
import { getMeta, setMeta } from "./store/contacts.ts";
import type { Sql } from "./store/sql.ts";
import type { Match, RouteName } from "./routes.ts";

/** The routes a copy's key opens. The last four carry no bearer: a platform or a browser calls them at /c/<id>/... */
const ROUTES: ReadonlySet<RouteName> = new Set<RouteName>([
  "nudge", "channels", "channelAsk", "channelAskDrop", "channelAnswers", "channelMain", "channelPut", "channelPair", "channelDelete", "channelTake", "channelSay",
  "correspondence", "people", "peopleSet", "contactAdd", "contactPut", "contactDelete", "contactInvite", "message", "messageDecide",
  "sources", "sourcePut", "sourceDelete", "sourceApps", "sourceApp", "sourceLink", "sourceSignedIn", "actionsFind", "actionRun", "copyLeave",
  "catalog", "connections", "connectionAdd", "connectionKey", "connectionDelete",
  "channelHook", "sourceHook", "sourceBack", "connectBack", "connectClient",
]);

const SIGNED = new Set<RouteName>([
  "vaultList", "vaultPut", "vaultDelete", "wallet", "walletPut", "walletEdit", "walletDelete",
  "logins", "loginPut", "loginDelete", "calls", "ring", "linkTunnel",
]);

/** External callbacks authenticate by their own signatures or opaque names, never a Mac session. */
export const copyCallback = (route: Match): boolean =>
  route.name === "hook" || route.name === "channelHook" || route.name === "channelVoice";

/** Synchronous within one hub. A signed-in copy never falls back to anonymous access. */
export function admitCopy(sql: Sql, account: string | null): boolean {
  const bound = getMeta(sql, "copy.account");
  if (bound) return account === bound;
  if (account) setMeta(sql, "copy.account", account);
  return true;
}

/** The name of the hub that holds everything of the owner's own cloud. */
export const OWN_HUB = "egg";
export const copyHub = (copy: string): string => `c:${copy}`;
/** Is a hub with this name a copy's? Its messages are never handed to a helper's object. */
export const isCopyHub = (name: string | undefined): boolean | null => (name === undefined ? null : name.startsWith("c:"));

/** Takes the copy's id off the front of a path. */
export function copyPath(pathname: string): { copy: string | null; pathname: string } {
  const m = /^\/c\/([^/]+)(\/.*)$/.exec(pathname);
  return m && COPY_ID.test(m[1]!) ? { copy: m[1]!, pathname: m[2]! } : { copy: null, pathname };
}

/** The copy a bearer belongs to. null when it is not a copy's key. */
export async function copyOf(header: string | null): Promise<string | null> {
  const key = /^Bearer (.+)$/.exec(header ?? "")?.[1] ?? "";
  return COPY_KEY.test(key) ? copyId(key) : null;
}

/** May a copy use this route. */
export function copyMay(route: Match): boolean {
  return ROUTES.has(route.name) && !OWN_CHANNELS.includes(route.params.channel ?? "");
}

/** A route of a helper's computer, or the keys it thinks with: a copy's only behind an account's session. */
export const computerRoute = (route: Match): boolean => (route.id !== null && route.name !== "hook") || route.name === "keysList" || route.name === "keysPut";

/**
 * Whose request this is, once its bearer was read. `keyed` is the copy of the bearer, `path` the copy in the address,
 * `signed` whether it carries a live session of an account.
 */
export type Asked = { copy: string | null } | { refuse: 401 | 403 | 404; why?: string };
export function copyAsked(route: Match, keyed: string | null, path: string | null, signed = false): Asked {
  // The owner's own token works on plain addresses only.
  if (!keyed) return path ? { refuse: 404 } : { copy: null };
  if (path && path !== keyed) return { refuse: 401 };
  if (copyMay(route)) return { copy: keyed };
  const needsAccount = computerRoute(route) || SIGNED.has(route.name) || (ROUTES.has(route.name) && !copyCallback(route));
  if (needsAccount && !path) return signed ? { copy: keyed } : { refuse: 403, why: "Sign in to Opal first" };
  return { refuse: 403, why: "Unknown copy route" };
}

/** Where a request is served: the hub, and the address platforms are told to call. */
export type Place = { hub: DurableObjectStub<import("./hub.ts").Hub>; origin: string; copy: string | null };
export function place(env: Env, url: URL, copy: string | null): Place {
  return { hub: env.HUB.getByName(copy ? copyHub(copy) : OWN_HUB), origin: copy ? `${url.origin}/c/${copy}` : url.origin, copy };
}
