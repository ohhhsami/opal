// Candidate bytes have write-once keys. Only the site object can make a sealed revision live.
import { Site, type VisitorCheck, type Site as Published } from "@egg/schema";
import type { Sql } from "../store/sql.ts";
import { getSite, getData, keep, kept, putData, putSite } from "./site-store.ts";

export type Revision = { site: Published; data: unknown; check?: VisitorCheck; base: number; previous: string | null; files: string[]; state: "draft" | "sealed" | "verified" | "live" };
export const revisionKey = (site: string, rev: string, file: string) => `revisions/${site}/${rev}/${file}`;
export const revisionOf = (sql: Sql, rev: string): Revision | null => JSON.parse(kept(sql, "revision:" + rev) ?? "null");
export const saveRevision = (sql: Sql, rev: string, value: Revision): void => keep(sql, "revision:" + rev, JSON.stringify(value));

export function candidate(sql: Sql, site: Published, data: unknown, files: string[], rev: string, check?: VisitorCheck): Revision {
  const live = getSite(sql);
  const previous = live?.revision ?? (live ? "legacy" : null);
  if (live && previous === "legacy" && !revisionOf(sql, "legacy")) {
    saveRevision(sql, "legacy", { site: live, data: getData(sql), files: [], base: 0, previous: null, state: "live" });
  }
  const next = Site.parse({ ...site, revision: rev, canRollBack: !!previous, version: (live?.version ?? 0) + 1, edit: live?.edit, editors: live?.editors,
    createdAt: live?.createdAt ?? site.createdAt, thumb: live?.thumb });
  const value: Revision = { site: next, data, files, check, base: live?.version ?? 0, previous, state: "draft" };
  saveRevision(sql, rev, value);
  return value;
}

export function promote(sql: Sql, rev: string, owner: string): Published | null {
  const next = revisionOf(sql, rev);
  const live = getSite(sql);
  if (!next || next.site.owner.id !== owner) return null;
  if (live?.revision === rev) return live;
  if (next.state !== "verified" || next.base !== (live?.version ?? 0)) return null;
  putSite(sql, next.site);
  putData(sql, next.data);
  saveRevision(sql, rev, { ...next, state: "live" });
  return next.site;
}

export function rollBack(sql: Sql, version: number): Published | null {
  const live = getSite(sql);
  if (!live?.revision || live.version !== version) return null;
  const previous = revisionOf(sql, live.revision)?.previous;
  const saved = previous && revisionOf(sql, previous);
  if (!saved) return null;
  const site = { ...saved.site, edit: live.edit, editors: live.editors, visibility: live.visibility, login: live.login, version: version + 1, updatedAt: new Date().toISOString() };
  putSite(sql, site);
  putData(sql, saved.data);
  return site;
}
