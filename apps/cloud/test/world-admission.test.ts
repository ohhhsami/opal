import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { Sql } from "../src/store/sql.ts";
import { Admissions, ROOM_LIMIT, ROOM_TARGET } from "../src/world/admission.ts";

function directory() {
  const db = new DatabaseSync(":memory:");
  const sql: Sql = { exec: (query, ...params) => db.prepare(query).all(...(params as never[])) as never[] };
  const seats = new Admissions(sql);
  const now = 1_000_000;
  const reserve = (ticket: string, account: string | null = ticket, prefer: number | null = null, from = ticket, at = now) =>
    seats.reserve({ ticket, account, from, prefer, skip: [] }, at);
  return { seats, reserve, now };
}

describe("Everyone room admissions", () => {
  it("fills a room to its target, keeps parties together with spare seats, and reuses freed rooms", () => {
    const { seats, reserve } = directory();
    for (let i = 0; i < ROOM_TARGET; i += 1) expect(reserve(`first${i}`)).toBe(1);
    expect(reserve("overflow")).toBe(2);
    expect(reserve("same account", "overflow")).toBe(2);
    for (let i = ROOM_TARGET; i < ROOM_LIMIT; i += 1) expect(reserve(`party${i}`, `party${i}`, 1)).toBe(1);
    expect(reserve("another party member", "another party member", 1)).toBe(2);
    for (let i = 0; i <= ROOM_LIMIT - ROOM_TARGET; i += 1) seats.release(`first${i}`);
    expect(reserve("newcomer")).toBe(1);
  });

  it("counts guest reservations across rooms and frees expired upgrades", () => {
    const { seats, reserve, now } = directory();
    for (let i = 0; i < ROOM_TARGET; i += 1) reserve(`first${i}`);
    for (let i = 0; i < 8; i += 1) expect(reserve(`guest${i}`, null, i % 2 ? 1 : 2, "same")).toBe(i % 2 ? 1 : 2);
    expect(reserve("extra", null, 2, "same")).toBeNull();
    seats.release("guest1");
    expect(reserve("extra", null, 2, "same")).toBe(2);
    expect(reserve("later", null, null, "same", now + 60_001)).toBe(1);
  });

  it("keeps hibernating seats and clears stale directory entries after checking live sockets", () => {
    const { seats, reserve, now } = directory();
    reserve("still here", null, null, "from");
    reserve("left", null, null, "from");
    seats.confirm("still here", now);
    seats.confirm("left", now);
    const later = now + 11 * 60_000;
    expect(seats.due(later)).toEqual([1]);
    seats.reconcile(1, ["still here"], later);
    for (let i = 0; i < 7; i += 1) expect(reserve(`new${i}`, null, null, "from", later)).toBe(1);
    expect(reserve("excess", null, null, "from", later)).toBeNull();
    expect(seats.due(later)).toEqual([]);
  });
});
