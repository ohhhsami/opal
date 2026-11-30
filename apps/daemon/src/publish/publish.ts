// Putting a thing online, changing who sees it, and taking it down. The network keeps what is published; this
// copy only asks, as the signed-in owner.
import type { Site, SiteCard, SiteList, SitePatch } from "@egg/schema";
import type { Services } from "../services.ts";
import { candidates, gather, type Candidate } from "./sources.ts";

export type Published = Site & { url: string };
const withUrl = (s: Services, site: Site): Published => ({ ...site, url: `${s.network.url}/s/${site.id}` });

export async function publish(s: Services, source: string, opts: { visibility?: "public" | "private"; title?: string; about?: string } = {}, roots?: string[]): Promise<Published> {
  const g = gather(s.egg, source, roots);
  const { site } = await s.network.call<{ site: Site }>("POST", "/sites", {
    source, title: (opts.title ?? g.title).trim().slice(0, 120), about: (opts.about ?? g.about).slice(0, 300), kind: g.kind,
    visibility: opts.visibility ?? "private", together: g.together, login: g.login, data: g.data,
  });
  // A few at a time: a site can be thousands of small files.
  const queue = [...g.files];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let f = queue.shift(); f; f = queue.shift()) await s.network.put(site.id, f.path, f.bytes());
  }));
  await s.network.call("POST", `/sites/${site.id}/commit`, { files: g.files.map((f) => f.path) });
  return withUrl(s, site);
}

export type Shelf = { network: string | null; account: { id: string; name: string } | null; mine: Published[]; candidates: Candidate[] };
/** What home's Published shows: what is online, and what in the egg could be. */
export async function shelf(s: Services): Promise<Shelf> {
  const state = s.network.state();
  if (!state.account) return { ...state, mine: [], candidates: [] };
  await s.network.renew();
  const mine = await s.network.call<{ sites: Site[] }>("GET", "/sites/mine").then((r) => r.sites.map((site) => withUrl(s, site))).catch(() => [] as Published[]);
  // Signing out can have happened inside that call.
  if (!s.network.account) return { ...s.network.state(), mine: [], candidates: [] };
  const online = new Set(mine.map((m) => m.source));
  return { ...state, mine, candidates: candidates(s.egg).filter((c) => !online.has(c.source)) };
}

export const change = async (s: Services, id: string, patch: SitePatch): Promise<Published> => withUrl(s, (await s.network.call<{ site: Site }>("PATCH", `/sites/${id}`, patch)).site);
export const unpublish = (s: Services, id: string): Promise<unknown> => s.network.call("DELETE", `/sites/${id}`);

/** The public list. Asked without the session: it is the same for everyone. */
export const everyone = (s: Services, q: string, cursor: string | null): Promise<SiteList> =>
  s.network.call<SiteList>("GET", `/sites?q=${encodeURIComponent(q)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, undefined, false);

/** The address a thing opens at inside Egg: the owner's own session rides after the #, short-lived and only for visiting. */
export async function visitUrl(s: Services, id: string): Promise<string> {
  if (!/^[a-z2-7]{16}$/.test(id)) throw new Error("Nothing here");
  const token = s.network.account ? (await s.network.call<{ token: string }>("POST", "/account/visit", {}).catch(() => null))?.token : null;
  return `${s.network.url}/s/${id}#egg${token ? `&t=${token}` : ""}`;
}

export type { SiteCard };
