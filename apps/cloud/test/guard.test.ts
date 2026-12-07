import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { addAccount, migrateAccounts, nameTaken } from "../src/network/accounts.ts";
import type { Sql } from "../src/store/sql.ts";
import { bareName, Gate, GUARD, guestMayEnter, passOn, WORLD_RATES } from "../src/world/guard.ts";
import { keepOpens, migrateWorld, openOnce, opensOf } from "../src/world/store.ts";

const db = (migrate: (sql: Sql) => void): Sql => {
  const d = new DatabaseSync(":memory:");
  const sql: Sql = { exec: (query, ...params) => d.prepare(query).all(...(params as never[])) as never[] };
  migrate(sql);
  return sql;
};

describe("a gate", () => {
  it("lets a burst through, then drops, then refills with time", () => {
    const gate = new Gate(WORLD_RATES, 0);
    const passed = Array.from({ length: 30 }, () => gate.pass("here", 0)).filter((v) => v === "ok").length;
    expect(passed).toBe(24);
    expect(gate.pass("here", 1000)).toBe("ok");
  });

  it("keeps each kind to its own pace, under the pace for all", () => {
    const gate = new Gate(WORLD_RATES, 0);
    expect([1, 2, 3, 4].map(() => gate.pass("share:title", 0))).toEqual(["ok", "ok", "ok", "drop"]);
    expect(gate.pass("say", 0)).toBe("ok");
  });

  it("closes a socket that keeps sending far past its pace", () => {
    const gate = new Gate({ all: [1, 1] }, 0);
    gate.pass("x", 0);
    const verdicts = Array.from({ length: GUARD.closeAfter + 1 }, () => gate.pass("x", 0));
    expect(verdicts.at(-2)).toBe("drop");
    expect(verdicts.at(-1)).toBe("close");
  });
});

describe("guests", () => {
  it("come a few to an address, and leave room for people who signed in", () => {
    const same = Array.from({ length: GUARD.guestsPerAddress }, () => ({ guest: true, from: "a" }));
    expect(guestMayEnter(same.slice(1), "a", 400)).toBe(true);
    expect(guestMayEnter(same, "a", 400)).toBe(false);
    expect(guestMayEnter(same, "b", 400)).toBe(true);
    expect(guestMayEnter([...same, { guest: false, from: "a" }], "b", 10)).toBe(false);
  });

  it("are never told apart by what they sent", async () => {
    const asked = new Request("https://egg.test/w", { headers: { "x-egg-account": "forged", "x-egg-from": "forged", "CF-Connecting-IP": "1.2.3.4" } });
    const passed = await passOn(asked, null, "s");
    expect(passed.headers.get("x-egg-account")).toBeNull();
    expect(passed.headers.get("x-egg-from")).toMatch(/^[\w-]{16}$/);
    expect((await passOn(asked, null, "s")).headers.get("x-egg-from")).toBe(passed.headers.get("x-egg-from"));
  });

  it("may not go by an account's name, however it is written", () => {
    const sql = db(migrateAccounts);
    addAccount(sql, { id: "a_s", name: "th-eo" }, { id: "k1", publicKey: "pk", counter: 0, transports: [] }, new Date(0));
    for (const name of ["theo", "Théo!", "T H E O", "th_eo"]) expect(nameTaken(sql, bareName(name))).toBe(true);
    expect(nameTaken(sql, bareName("theon"))).toBe(false);
    expect(nameTaken(sql, bareName("!!"))).toBe(false);
  });
});

describe("opens", () => {
  it("count once a day for each address", () => {
    const sql = db(migrateWorld);
    expect(openOnce(sql, "t1", "a", 10)).toBe(true);
    expect(openOnce(sql, "t1", "a", 10)).toBe(false);
    expect(openOnce(sql, "t1", "b", 10)).toBe(true);
    expect(openOnce(sql, "t1", "a", 11)).toBe(true);
    expect([...opensOf(sql)]).toEqual([["t1", 3]]);
    keepOpens(sql, new Set(["t1"]), 13);
    expect(openOnce(sql, "t1", "b", 10)).toBe(true);
  });
});
