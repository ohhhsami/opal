import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { DIRECTORY_SHARDS, roleOf, safeSitePath, SITE_LIMITS, type SiteCard } from "@egg/schema";
import { addAccount, approveLink, endSessions, keepChallenge, mayTry, migrateAccounts, own, ownedSource, sessionLive, startLink, takeChallenge, takeLink } from "../src/network/accounts.ts";
import { list, matchOf, mergePage, migrateDirectory, searchShard, shardOf, unlist } from "../src/network/directory.ts";
import { countHere } from "../src/network/presence.ts";
import { matchNetwork } from "../src/network/router.ts";
import { addUpdate, compact, migrateSite, mineGet, mineSet, updateCount, updates } from "../src/network/site-store.ts";
import { readToken, signToken, whoAsks } from "../src/network/token.ts";
import type { Sql } from "../src/store/sql.ts";

const db = (migrate: (sql: Sql) => void): Sql => {
  const d = new DatabaseSync(":memory:");
  const sql: Sql = { exec: (query, ...params) => d.prepare(query).all(...(params as never[])) as never[] };
  migrate(sql);
  return sql;
};
const t0 = new Date("2026-11-30T10:00:00Z");
const later = (ms: number): Date => new Date(t0.getTime() + ms);
const ada = { id: "a_ada", name: "ada" };
const card = (id: string, title: string, about = "", updatedAt = t0.toISOString()): SiteCard => ({ id, title, about, owner: "ada", kind: "site", together: false, updatedAt, thumb: "", topics: [] });

describe("sessions", () => {
  it("are read back only when signed by this network and still in time", async () => {
    const token = await signToken("key", ada, "full", t0);
    expect(await readToken("key", token, t0)).toMatchObject({ account: ada, scope: "full", issued: t0.getTime() });
    expect(await readToken("other", token, t0)).toBeNull();
    expect(await readToken("key", token, later(31 * 24 * 3600 * 1000))).toBeNull();
    const [v, body, mac] = token.split(".");
    const forged = btoa(JSON.stringify({ a: "a_eve", n: "eve", s: "full", x: t0.getTime() + 1e9 })).replace(/=+$/, "");
    expect(await readToken("key", `${v}.${forged}.${mac}`, t0)).toBeNull();
    expect(body).toBeTruthy();
  });

  it("take only a visiting token from an address", async () => {
    const full = await signToken("key", ada, "full", t0);
    const visit = await signToken("key", ada, "visit", t0);
    expect(await whoAsks("key", new Request(`https://n.test/s/x/room?t=${full}`), t0)).toBeNull();
    expect((await whoAsks("key", new Request(`https://n.test/s/x/room?t=${visit}`), t0))?.scope).toBe("visit");
    expect((await whoAsks("key", new Request("https://n.test/", { headers: { cookie: `a=b; egg_session=${full}` } }), t0))?.scope).toBe("full");
  });

  it("end everywhere when the account says so", () => {
    const sql = db(migrateAccounts);
    addAccount(sql, ada, { id: "k1", publicKey: "pk", counter: 0, transports: [] }, t0);
    expect(sessionLive(sql, ada.id, t0.getTime())).toBe(true);
    endSessions(sql, ada.id, later(1000));
    expect(sessionLive(sql, ada.id, t0.getTime())).toBe(false);
    expect(sessionLive(sql, ada.id, later(2000).getTime())).toBe(true);
    expect(sessionLive(sql, "a_nobody", t0.getTime())).toBe(false);
  });
});

describe("accounts", () => {
  it("use a challenge once, and not after it ran out", () => {
    const sql = db(migrateAccounts);
    keepChallenge(sql, "c1", { name: "ada", account: "a_ada" }, t0);
    expect(takeChallenge(sql, "c1", t0)).toEqual({ name: "ada", account: "a_ada" });
    expect(takeChallenge(sql, "c1", t0)).toBeNull();
    keepChallenge(sql, "c2", {}, t0);
    expect(takeChallenge(sql, "c2", later(6 * 60 * 1000))).toBeNull();
  });

  it("link a copy of Egg only for the secret and the grant together, once", () => {
    const sql = db(migrateAccounts);
    addAccount(sql, ada, { id: "k1", publicKey: "pk", counter: 0, transports: [] }, t0);
    startLink(sql, "code", "secret#", 4318, t0);
    expect(takeLink(sql, "code", "secret#", "grant#", t0)).toBeNull(); // nobody said yes: and asking early ends it
    startLink(sql, "code2", "secret#", 4318, t0);
    expect(approveLink(sql, "code2", ada.id, "grant#", t0)).toBe(4318);
    expect(approveLink(sql, "code2", "a_eve", "eve#", t0)).toBeNull();
    startLink(sql, "code3", "secret#", 4318, t0);
    approveLink(sql, "code3", ada.id, "grant#", t0);
    expect(takeLink(sql, "code3", "secret#", "wrong#", t0)).toBeNull();
    expect(takeLink(sql, "code3", "secret#", "grant#", t0)).toBeNull(); // a wrong try ended it
    expect(takeLink(sql, "code2", "secret#", "grant#", t0)).toEqual(ada);
    expect(takeLink(sql, "code2", "secret#", "grant#", t0)).toBeNull();
    startLink(sql, "old", "s", 4318, t0);
    expect(approveLink(sql, "old", ada.id, "g", later(11 * 60 * 1000))).toBeNull();
  });

  it("hold back one address that asks too often", () => {
    const sql = db(migrateAccounts);
    for (let i = 0; i < 3; i += 1) expect(mayTry(sql, "1.2.3.4", 3, t0)).toBe(true);
    expect(mayTry(sql, "1.2.3.4", 3, t0)).toBe(false);
    expect(mayTry(sql, "5.6.7.8", 3, t0)).toBe(true);
    expect(mayTry(sql, "1.2.3.4", 3, later(11 * 60 * 1000))).toBe(true);
  });

  it("keep one address for one source", () => {
    const sql = db(migrateAccounts);
    own(sql, ada.id, "siteaaaaaaaaaaaa", "page:p_shop", t0);
    expect(ownedSource(sql, ada.id, "page:p_shop")).toBe("siteaaaaaaaaaaaa");
    expect(ownedSource(sql, "a_eve", "page:p_shop")).toBeNull();
  });

  it("move an address to the source of its new version", () => {
    const sql = db(migrateAccounts);
    own(sql, ada.id, "siteaaaaaaaaaaaa", "file:f_one", t0);
    own(sql, ada.id, "siteaaaaaaaaaaaa", "page:p_shop", t0);
    expect(ownedSource(sql, ada.id, "page:p_shop")).toBe("siteaaaaaaaaaaaa");
    expect(ownedSource(sql, ada.id, "file:f_one")).toBeNull();
  });
});

describe("the public list", () => {
  it("finds by word and by the start of the last word, titles first", () => {
    const sql = db(migrateDirectory);
    list(sql, card("a", "Trip budget", "A whiteboard of costs"));
    list(sql, card("b", "Whiteboard for teams", "Draw together"));
    list(sql, card("c", "Recipes"));
    expect(searchShard(sql, "whiteb", 10).map((c) => c.id)).toEqual(["b", "a"]);
    expect(searchShard(sql, "draw toge", 10).map((c) => c.id)).toEqual(["b"]);
    expect(searchShard(sql, "ada", 10)).toHaveLength(3);
    expect(searchShard(sql, 'x" OR title:*', 10)).toEqual([]);
    expect(matchOf("  ")).toBeNull();
  });

  it("drops a row the moment it is no longer public, and lists newest first without a query", () => {
    const sql = db(migrateDirectory);
    list(sql, card("a", "Old", "", "2026-11-01T00:00:00Z"));
    list(sql, card("b", "New", "", "2026-11-29T00:00:00Z"));
    expect(searchShard(sql, "", 10).map((c) => c.id)).toEqual(["b", "a"]);
    unlist(sql, "b");
    expect(searchShard(sql, "new", 10)).toEqual([]);
    list(sql, card("a", "Renamed"));
    expect(searchShard(sql, "old", 10)).toEqual([]);
    expect(searchShard(sql, "renamed", 10)).toHaveLength(1);
  });

  it("merges shards into pages that follow on from each other", () => {
    const shards = Array.from({ length: DIRECTORY_SHARDS }, () => db(migrateDirectory));
    const ids = Array.from({ length: 60 }, (_, i) => `site${String(i).padStart(3, "0")}`);
    ids.forEach((id, i) => list(shards[shardOf(id)]!, card(id, `Board ${i}`, "", new Date(t0.getTime() + i * 1000).toISOString())));
    const ask = (seen: number) => mergePage(shards.map((s) => searchShard(s, "board", seen + SITE_LIMITS.page + 1)), seen);
    const one = ask(0);
    const two = ask(Number(one.cursor));
    const three = ask(Number(two.cursor));
    expect(one.sites).toHaveLength(24);
    expect(three.cursor).toBeNull();
    const all = [...one.sites, ...two.sites, ...three.sites].map((c) => c.id);
    expect(new Set(all).size).toBe(60);
    expect(one.sites[0]!.id).toBe("site059");
  });
});

describe("a room's kept state", () => {
  it("gives a newcomer the document, and folds many updates into one", () => {
    const sql = db(migrateSite);
    const a = new Y.Doc();
    a.on("update", (u: Uint8Array) => addUpdate(sql, u));
    for (let i = 0; i < 30; i += 1) a.getMap("state").set(`k${i}`, i);
    expect(updateCount(sql)).toBe(30);
    compact(sql);
    expect(updateCount(sql)).toBe(1);
    a.getMap("state").set("after", true);
    const b = new Y.Doc();
    for (const u of updates(sql)) Y.applyUpdate(b, u);
    expect(b.getMap("state").get("k29")).toBe(29);
    expect(b.getMap("state").get("after")).toBe(true);
  });

  it("keeps an update larger than one stored value", () => {
    const sql = db(migrateSite);
    const a = new Y.Doc();
    a.getText("t").insert(0, "x".repeat(2_300_000));
    addUpdate(sql, Y.encodeStateAsUpdate(a));
    const b = new Y.Doc();
    for (const u of updates(sql)) Y.applyUpdate(b, u);
    expect(b.getText("t").length).toBe(2_300_000);
  });

  it("keeps a small store per visitor", () => {
    const sql = db(migrateSite);
    expect(mineSet(sql, "a_ada", "score", { best: 3 })).toBe(true);
    expect(mineGet(sql, "a_ada", "score")).toEqual({ best: 3 });
    expect(mineGet(sql, "a_eve", "score")).toBeNull();
    expect(mineSet(sql, "a_ada", "big", "x".repeat(70_000))).toBe(false);
    mineSet(sql, "a_ada", "score", null);
    expect(mineGet(sql, "a_ada", "score")).toBeNull();
  });
});

describe("who is in a thing now", () => {
  it("counts people, not tabs, and not a page put behind another", () => {
    const bo = { id: "a_bo", name: "bo" };
    expect(countHere([])).toBe(0);
    expect(countHere([{ account: ada }, { account: ada }, { account: bo }])).toBe(2);
    expect(countHere([{ account: null }, { account: null }, { account: ada }])).toBe(3);
    expect(countHere([{ account: ada, away: true }, { account: null, away: true }, { account: bo }])).toBe(1);
    expect(countHere([{ account: ada, away: true }, { account: ada }, null])).toBe(1);
  });
});

describe("who may change a thing", () => {
  const site = { owner: ada, edit: "people" as const, editors: ["bo"] };
  it("is the owner, then whoever the setting names; everyone else views", () => {
    expect(roleOf(site, ada)).toBe("owner");
    expect(roleOf(site, { id: "a_bo", name: "bo" })).toBe("edit");
    expect(roleOf(site, { id: "a_cy", name: "cy" })).toBe("view");
    expect(roleOf(site, null)).toBe("view");
    expect(roleOf({ ...site, edit: "signed-in" }, { id: "a_cy", name: "cy" })).toBe("edit");
    expect(roleOf({ ...site, edit: "signed-in" }, null)).toBe("view");
    expect(roleOf({ ...site, edit: "anyone" }, null)).toBe("edit");
    expect(roleOf({ ...site, edit: "owner" }, { id: "a_bo", name: "bo" })).toBe("view");
  });
});

describe("the network's routes", () => {
  it("match addresses, and a file path cannot climb out", () => {
    expect(matchNetwork("GET", "/s/abcdefghijklmnop")).toMatchObject({ name: "frame" });
    expect(matchNetwork("GET", "/s/abcdefghijklmnop/~/")).toMatchObject({ name: "index" });
    expect(matchNetwork("GET", "/s/abcdefghijklmnop/~/a/b.css")).toMatchObject({ name: "file", params: { key: "a/b.css" } });
    expect(matchNetwork("GET", "/h/h_first/state")).toBeNull();
    expect(safeSitePath("a/../b")).toBeNull();
    expect(safeSitePath("/etc")).toBeNull();
    expect(safeSitePath("a/b.css")).toBe("a/b.css");
  });
});
