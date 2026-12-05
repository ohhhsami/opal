// Putting a thing online, changing who sees it, and taking it down. The network keeps what is published; this
// copy only asks, as the signed-in owner.
import { assertVisibility } from "./decisions.ts";
import type { Site, SiteCard, SiteList, SitePatch } from "@egg/schema";
import type { Services } from "../services.ts";
import { candidates, gather, type Candidate, type Gathered } from "./sources.ts";
import { picture, pictureMissing } from "./thumb.ts";

/** `here`: how many people have it open in front of them now, as the network last said. */
export type Published = Site & { url: string; here: number };
const withUrl = (s: Services, site: Site, here = 0): Published => ({ ...site, url: `${s.network.url}/s/${site.id}`, here });

function catalogSites(s:Services,sites:Site[],replace=false) {
  const account=s.network.account;
  if(!account)return;
  const key=JSON.stringify([s.network.url,account.id]), db=s.egg.db;
  const changed=db.transaction(()=>{
    let changes=replace ? db.run("DELETE FROM personal_publications WHERE account=? AND id NOT IN (SELECT value FROM json_each(?))",key,JSON.stringify(sites.map(x=>x.id))).changes : 0;
    for(const site of sites) {
      changes+=db.run("INSERT INTO personal_publications VALUES(?,?,?) ON CONFLICT(account,id) DO UPDATE SET title=excluded.title WHERE title!=excluded.title",key,site.id,site.title).changes;
      changes+=db.run("INSERT INTO personal_publication_kinds(account,id,kind) VALUES(?,?,?) ON CONFLICT(account,id) DO UPDATE SET kind=excluded.kind WHERE kind!=excluded.kind",key,site.id,site.kind).changes;
    }
    return changes;
  });
  if(changed)s.personal.tell();
}

/** `replaces`: something already online that this is a new version of. It keeps its address and how it is seen. */
export async function publish(s: Services, source: string, opts: { visibility?: "public" | "private"; title?: string; about?: string; replaces?: Site } = {}, prepared?: Gathered, progress?: (step: string) => void): Promise<Published> {
  const g = prepared ?? gather(s.egg, source);
  const { site } = await s.network.call<{ site: Site }>("POST", "/sites/candidates", {
    gameRules: g.gameRules, verify: g.verify, files: g.files.map(f => f.path), source, title: (opts.title ?? g.title).trim().slice(0, 120), about: (opts.about ?? g.about).slice(0, 300), kind: g.kind,
    visibility: opts.visibility ?? opts.replaces?.visibility ?? "private", together: g.together, login: g.login, topics: g.topics ?? [], data: g.data,
    ...(opts.replaces ? { replaces: opts.replaces.id } : {}),
  });
  const revision = site.revision;
  if (!revision) throw new Error("The network did not create a candidate");
  // A few at a time: a site can be thousands of small files.
  progress?.("Uploading files");
  const queue = [...g.files];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let f = queue.shift(); f; f = queue.shift()) await s.network.put(site.id, f.path, f.bytes(), revision);
  }));
  await s.network.call("POST", `/sites/${site.id}/seal`, { revision });
  progress?.("Checking the visitor page");
  await s.network.verify(`${s.network.url}/s/${site.id}?candidate=${revision}`, site, g.verify);
  await s.network.call("POST", `/sites/${site.id}/verified`, { revision });
  assertVisibility(s, source, site.visibility);
  if (opts.replaces) assertVisibility(s, opts.replaces.source, site.visibility);
  progress?.("Publishing the verified page");
  const { site: live } = await s.network.call<{ site: Site }>("POST", `/sites/${site.id}/commit`, { revision });
  // How it looks now, for the world. After the answer, never in its way.
  catalogSites(s,[live]);
  void picture(s, live);
  return withUrl(s, live);
}

export type Shelf = { network: string | null; account: { id: string; name: string } | null; hasCreations: boolean; mine: Published[]; mineUnavailable?: boolean; candidates: Candidate[] };
/** What home's Published shows: what is online, and what in the egg could be. */
export async function shelf(s: Services): Promise<Shelf> {
  const { definition, db } = s.egg;
  const hasCreations = Object.values(definition.pages).some((page) => page.kind !== "folder")
    || !!db.get("SELECT 1 FROM files LIMIT 1")
    || !!db.get("SELECT 1 FROM stage WHERE kind IN ('card', 'ink', 'item') LIMIT 1");
  const local = { hasCreations, mine: [], candidates: [] };
  const state = s.network.state();
  if (!state.account) return { ...state, ...local };
  await s.network.renew();
  // A network from before the count says nothing of who is here: nobody, then.
  const mine = await s.network.call<{ sites: Site[]; here?: Record<string, number> }>("GET", "/sites/mine").then((r) => r.sites.map((site) => withUrl(s, site, Number(r.here?.[site.id]) || 0))).catch(() => null);
  // Signing out can have happened inside that call.
  if (!s.network.account) return { ...s.network.state(), ...local };
  if (!mine) return { ...state, hasCreations, mine: [], mineUnavailable: true, candidates: candidates(s.egg) };
  catalogSites(s,mine,true);
  pictureMissing(s, mine);
  const online = new Set(mine.map((m) => m.source));
  return { ...state, hasCreations, mine, candidates: candidates(s.egg).filter((c) => !online.has(c.source)) };
}

/** The owner's things online, as the network has them. */
export const mine = async (s: Services): Promise<Site[]> => (await s.network.call<{ sites: Site[] }>("GET", "/sites/mine")).sites;
const sameTitle = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
/** What a new publish of `source` titled `title` is a version of: the same source, else the one thing online with that title. */
export function versionOf(online: Site[], source: string, title: string): Site | undefined {
  return online.find((x) => x.source === source) ?? online.find((x) => sameTitle(x.title, title));
}

export async function change(s: Services, id: string, patch: SitePatch): Promise<Published> {
  if (patch.visibility === "public") {
    const target = (await mine(s)).find(site => site.id === id);
    if (!target) throw new Error("Unknown publication");
    assertVisibility(s, target.source, "public");
  }
  const { site } = await s.network.call<{ site: Site }>("PATCH", `/sites/${id}`, patch);
  // Turned public with no picture yet: it is about to be shown in the world.
  if (site.visibility === "public" && !site.thumb) void picture(s, site);
  catalogSites(s,[site]);
  return withUrl(s, site);
}
export async function unpublish(s:Services,id:string) {
  const account=JSON.stringify([s.network.url,s.network.account?.id]);
  const out=await s.network.call("DELETE",`/sites/${id}`);
  s.egg.db.run("DELETE FROM personal_publications WHERE account=? AND id=?",account,id);s.personal.tell();return out;
}

/** The public list. Asked without the session: it is the same for everyone. */
export const everyone = (s: Services, q: string, cursor: string | null): Promise<SiteList> =>
  s.network.call<SiteList>("GET", `/sites?q=${encodeURIComponent(q)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, undefined, false);

/**
 * The address a thing opens at inside Egg: the owner's own session rides after the #, short-lived and only for
 * visiting. `room` names a table of the thing's own: a game shared in the world opens at the table of that share.
 */
export async function visitUrl(s: Services, id: string, room?: string | null): Promise<string> {
  if (!/^[a-z2-7]{16}$/.test(id)) throw new Error("Nothing here");
  const token = s.network.account ? (await s.network.call<{ token: string }>("POST", "/account/visit", {}).catch(() => null))?.token : null;
  const table = room && /^[A-Za-z0-9_-]{8,40}$/.test(room) ? `&room=${room}` : "";
  return `${s.network.url}/s/${id}#egg${token ? `&t=${token}` : ""}${table}`;
}

/** The address of the world inside Egg (plan/35-world.md). The owner's visiting session rides after the #, as it does for a thing. */
export async function worldUrl(s: Services): Promise<string> {
  if (!s.network.url) throw new Error("Set the cloud up first");
  const token = s.network.account ? (await s.network.call<{ token: string }>("POST", "/account/visit", {}).catch(() => null))?.token : null;
  return `${s.network.url}/world#egg${token ? `&t=${token}` : ""}`;
}

export type { SiteCard };
