import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { CREATURE_LIMITS } from "@egg/schema/creature";
import { creatureOf, isFigureId } from "@egg/schema/world";
import { matchFigures } from "../src/figures/router.ts";
import { dropFigure, figure, figuresOf, keepFigure, lookOf, migrateFigures, ownerOf, setLook } from "../src/figures/store.ts";
import type { Sql } from "../src/store/sql.ts";

const db = (): Sql => {
  const d = new DatabaseSync(":memory:");
  const sql: Sql = { exec: (query, ...params) => d.prepare(query).all(...(params as never[])) as never[] };
  migrateFigures(sql);
  return sql;
};
const NOW = new Date("2026-12-01T10:00:00.000Z");
const ID = "abcdefghijklmnop";
const ID2 = "qrstuvwxyz234567";
const blob = { name: "Blob", body: [{ kind: "ball", at: [0, 0.4, 0], r: 0.4, colour: "#ff7a9c" }] };

describe("a look as it is passed on", () => {
  it("takes any creature's reference and nothing else", () => {
    for (const ok of ["fox", "bluebird", "furlo", "rock-crab2", `own:${ID}`]) expect(creatureOf(ok)).toBe(ok);
    for (const no of ["", "Fox", "1fox", "fox!", "own:short", `own:${ID}x`, `own:ABCDEFGHIJKLMNOP`, "a".repeat(33), 7, null, "own:", "<b>"]) expect(creatureOf(no)).toBe("");
  });
  it("knows a figure's id", () => {
    expect(isFigureId(ID)).toBe(true);
    expect(isFigureId("abc")).toBe(false);
    expect(isFigureId("abcdefghijklmno1")).toBe(false);
  });
});

describe("the routes of figures", () => {
  it("names mine and look before an id", () => {
    expect(matchFigures("GET", "/figures/mine")).toEqual({ name: "mine", id: null });
    expect(matchFigures("PUT", "/figures/look")).toEqual({ name: "look", id: null });
    expect(matchFigures("POST", "/figures")).toEqual({ name: "add", id: null });
    expect(matchFigures("GET", `/figures/${ID}`)).toEqual({ name: "get", id: ID });
    expect(matchFigures("PUT", `/figures/${ID}`)).toEqual({ name: "put", id: ID });
    expect(matchFigures("DELETE", `/figures/${ID}/`)).toEqual({ name: "remove", id: ID });
    expect(matchFigures("GET", "/figures")).toBeNull();
    expect(matchFigures("GET", `/figures/${ID}/more`)).toBeNull();
    expect(matchFigures("GET", "/worlds/mine")).toBeNull();
  });
});

describe("figures kept with an account", () => {
  it("clamps what it keeps, under the id it is given, and says what it changed", () => {
    const sql = db();
    const kept = keepFigure(sql, "a_ada", ID, { ...blob, id: "other", open: true, wobble: 1 }, NOW);
    expect(kept.ok).toBe(true);
    if (!kept.ok) return;
    expect(kept.doc.id).toBe(ID);
    expect(kept.doc.open).toBe(true);
    expect(kept.fixed.some((f) => f.includes("wobble"))).toBe(true);
    expect(figure(sql, ID)).toEqual(kept.doc);
    expect(figuresOf(sql, "a_ada")).toEqual([kept.doc]);
    expect(ownerOf(sql, ID)).toBe("a_ada");
  });

  it("writes an owner's figure again, and refuses another's", () => {
    const sql = db();
    keepFigure(sql, "a_ada", ID, blob, NOW);
    const again = keepFigure(sql, "a_ada", ID, { ...blob, name: "Blob two" }, NOW);
    expect(again.ok && again.doc.name).toBe("Blob two");
    expect(keepFigure(sql, "a_bob", ID, blob, NOW)).toEqual({ ok: false, status: 403, error: "Not yours" });
    expect(figuresOf(sql, "a_ada")).toHaveLength(1);
    expect(figuresOf(sql, "a_bob")).toHaveLength(0);
  });

  it("keeps fifty at most, and lets one be written again at fifty", () => {
    const sql = db();
    const ids = Array.from({ length: CREATURE_LIMITS.owned }, (_, i) => `abcdefghijklm${"234567abcdefghijklmnopqrstuvwxyz"[i % 32]}${"abc"[Math.floor(i / 32)]}a`);
    for (const id of ids) expect(keepFigure(sql, "a_ada", id, blob, NOW).ok).toBe(true);
    const more = keepFigure(sql, "a_ada", ID2, blob, NOW);
    expect(more.ok).toBe(false);
    expect(!more.ok && more.status).toBe(409);
    expect(keepFigure(sql, "a_ada", ids[0]!, blob, NOW).ok).toBe(true);
  });

  it("keeps nothing over 64 KB: the clamp brings even a crowded one well under", () => {
    const sql = db();
    const crowded = { ...blob, body: Array.from({ length: 40 }, () => ({ ...blob.body[0], name: "n".repeat(300) })), look: { flats: Array.from({ length: 20 }, () => ({ shape: "pixels", rows: Array.from({ length: 80 }, () => "a".repeat(80)), colours: { a: "#ff0000" } })) } };
    const kept = keepFigure(sql, "a_ada", ID, crowded, NOW);
    expect(kept.ok).toBe(true);
    if (kept.ok) expect(new TextEncoder().encode(JSON.stringify(kept.doc)).length).toBeLessThanOrEqual(CREATURE_LIMITS.bytes);
  });

  it("removes only the owner's", () => {
    const sql = db();
    keepFigure(sql, "a_ada", ID, blob, NOW);
    expect(dropFigure(sql, "a_bob", ID)).toBe(false);
    expect(dropFigure(sql, "a_ada", ID)).toBe(true);
    expect(figure(sql, ID)).toBeNull();
  });

  it("keeps the reference the account wears, and clears it for anything else", () => {
    const sql = db();
    expect(lookOf(sql, "a_ada")).toBe("");
    expect(setLook(sql, "a_ada", `own:${ID}`)).toBe(`own:${ID}`);
    expect(lookOf(sql, "a_ada")).toBe(`own:${ID}`);
    expect(setLook(sql, "a_ada", "furlo")).toBe("furlo");
    expect(lookOf(sql, "a_ada")).toBe("furlo");
    expect(setLook(sql, "a_ada", "Not A Ref")).toBe("");
    expect(lookOf(sql, "a_ada")).toBe("");
  });
});
