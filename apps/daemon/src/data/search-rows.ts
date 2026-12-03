// One row of the search index, and who wrote it. Each indexer clears and writes only its own rows.
import type { HitPlace, SearchKind } from "@egg/schema";
import { createHash } from "node:crypto";
import type { Db } from "./db.ts";

export type Src = "def" | "record" | "site" | "seen" | "file";
export type Row = { ref: string; kind: SearchKind; collection?: string | null; title: string; text?: string; /** What the row belongs to and goes with. */ home: string; place?: HitPlace; crumb?: string; src: Src };

const TEXT_MAX = 40_000;

export function put(db: Db, r: Row): void {
  db.run("INSERT INTO search (ref, kind, collection, title, text, home, place, crumb, src) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    r.ref, r.kind, r.collection ?? null, r.title.slice(0, 200), (r.text ?? "").slice(0, TEXT_MAX), r.home, r.place ? JSON.stringify(r.place) : null, r.crumb ?? null, r.src);
}

/** A short mark of some text, to tell whether it changed since it was indexed. */
export const stampOf = (text: string): string => createHash("sha1").update(text).digest("hex").slice(0, 16);

export const stamped = (db: Db, key: string): string | undefined => db.get<{ stamp: string }>("SELECT stamp FROM indexed WHERE key = ?", key)?.stamp;
export const stamp = (db: Db, key: string, value: string): void => { db.run("INSERT INTO indexed (key, stamp) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET stamp = excluded.stamp", key, value); };
