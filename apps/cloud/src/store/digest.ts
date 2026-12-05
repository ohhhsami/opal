// The digest: what the cloud half may know about the egg. Anything outside the read scope is dropped on arrival.
import { Digest, Hatchling, scopeAllows } from "@egg/schema";
import { getBlob, getMeta, putBlob, setMeta, type Sql } from "./sql.ts";

export type DigestInfo = { commit: string | null; sentAt: string; collections: string[]; dropped: string[] };

/** Keeps only the collections and fields the hatchling may read. Returns what was cut so the sender can see it. */
export function limitToScope(digest: Digest, read: string[]): { digest: Digest; dropped: string[] } {
  const dropped: string[] = [];
  const extract: Digest["extract"] = {};
  for (const [collection, rows] of Object.entries(digest.extract)) {
    const whole = scopeAllows(read, collection);
    const fields = new Set(read.filter((r) => r.startsWith(`${collection}.`)).map((r) => r.slice(collection.length + 1)));
    if (!whole && fields.size === 0) {
      dropped.push(collection);
      continue;
    }
    if (whole) {
      extract[collection] = rows;
      continue;
    }
    const cut = new Set<string>();
    extract[collection] = rows.map((row) => {
      const kept: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(row)) {
        if (key === "id" || key === "updatedAt" || fields.has(key)) kept[key] = value;
        else cut.add(`${collection}.${key}`);
      }
      return kept;
    });
    dropped.push(...cut);
  }
  return { digest: { ...digest, extract }, dropped };
}

export function storeDigest(sql: Sql, digest: Digest, read: string[]): DigestInfo {
  const limited = limitToScope(digest, read);
  putBlob(sql, "digest", JSON.stringify(limited.digest));
  const info: DigestInfo = { commit: digest.commit, sentAt: digest.sentAt, collections: Object.keys(limited.digest.extract), dropped: limited.dropped };
  setMeta(sql, "digest.info", info);
  return info;
}

export function readDigest(sql: Sql): Digest | null {
  const text = getBlob(sql, "digest");
  return text ? (JSON.parse(text) as Digest) : null;
}

export const digestInfo = (sql: Sql): DigestInfo | null => getMeta<DigestInfo>(sql, "digest.info");

/** A digest may carry a newer hatchling file. It only counts if it is valid and is this hatchling. */
export function hatchlingFrom(digest: Digest, id: string): Hatchling | null {
  const parsed = Hatchling.safeParse(digest.hatchling);
  return parsed.success && parsed.data.id === id ? parsed.data : null;
}
