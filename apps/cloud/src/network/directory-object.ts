// One shard of the public list.
import { DurableObject } from "cloudflare:workers";
import type { SiteCard } from "@egg/schema";
import type { Sql } from "../store/sql.ts";
import { everyListed, list, listedBy, migrateDirectory, searchShard, unlist, type Scored } from "./directory.ts";

export class Directory extends DurableObject<Env> {
  #sql: Sql;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#sql = { exec: (query, ...params) => ctx.storage.sql.exec(query, ...(params as SqlStorageValue[])).toArray() as never[] };
    migrateDirectory(this.#sql);
  }

  add(card: SiteCard): void { list(this.#sql, card); }
  remove(id: string): void { unlist(this.#sql, id); }
  search(q: string, limit: number): Scored[] { return searchShard(this.#sql, q, limit); }
  by(owner: string, limit: number): Scored[] { return listedBy(this.#sql, owner, limit); }
  every(after: string, limit: number): SiteCard[] { return everyListed(this.#sql, after, limit); }
}
