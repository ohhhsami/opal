import type { Digest } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { digestInfo, hatchlingFrom, limitToScope, readDigest, storeDigest } from "../src/store/digest.ts";
import { getBlob, putBlob } from "../src/store/sql.ts";
import { memoryDb, pip } from "./db.ts";

const digest: Digest = {
  commit: "abc123",
  definition: { "collections/c_suppliers.json": "{}" },
  extract: {
    c_suppliers: [{ id: "r_1", f_name: "Supplier A", f_price: 12 }],
    c_orders: [{ id: "r_9", f_total: 40, f_customer: "Private Person", f_address: "1 Home St" }],
    c_payroll: [{ id: "r_5", f_salary: 99999 }],
  },
  notes: "Supplier A updates prices on Mondays",
  hatchling: pip,
  sentAt: "2026-11-24T06:00:00Z",
};

describe("digest", () => {
  it("keeps whole collections in the read scope, only the scoped fields of others, and drops the rest", () => {
    const { digest: limited, dropped } = limitToScope(digest, pip.scope.read);
    expect(limited.extract).toEqual({
      c_suppliers: [{ id: "r_1", f_name: "Supplier A", f_price: 12 }],
      c_orders: [{ id: "r_9", f_total: 40 }],
    });
    expect(dropped.sort()).toEqual(["c_orders.f_address", "c_orders.f_customer", "c_payroll"]);
    expect(JSON.stringify(limited)).not.toContain("99999");
    expect(JSON.stringify(limited)).not.toContain("Private Person");
  });

  it("keeps everything for a star scope and nothing for an empty one", () => {
    expect(limitToScope(digest, ["*"]).dropped).toEqual([]);
    expect(limitToScope(digest, []).digest.extract).toEqual({});
  });

  it("stores only the limited digest, with the commit a run will stamp on its proposals", () => {
    const sql = memoryDb();
    const info = storeDigest(sql, digest, pip.scope.read);
    expect(info).toMatchObject({ commit: "abc123", collections: ["c_suppliers", "c_orders"] });
    expect(digestInfo(sql)?.commit).toBe("abc123");
    const stored = readDigest(sql)!;
    expect(stored.notes).toBe("Supplier A updates prices on Mondays");
    expect(stored.definition).toEqual(digest.definition);
    expect(getBlob(sql, "digest")).not.toContain("f_salary");
  });

  it("stores text larger than one SQLite value in pieces", () => {
    const sql = memoryDb();
    const big = "é".repeat(1_000_001);
    putBlob(sql, "big", big);
    expect(getBlob(sql, "big")).toBe(big);
    expect(sql.exec(`SELECT COUNT(*) AS n FROM blobs WHERE name = 'big'`)[0]).toEqual({ n: 3 });
    putBlob(sql, "big", "small");
    expect(getBlob(sql, "big")).toBe("small");
    expect(getBlob(sql, "none")).toBeNull();
  });

  it("takes a newer hatchling file from a digest only when it is valid and its own", () => {
    expect(hatchlingFrom(digest, "h_prices")?.job).toBe(pip.job);
    expect(hatchlingFrom(digest, "h_other")).toBeNull();
    expect(hatchlingFrom({ ...digest, hatchling: { id: "h_prices" } }, "h_prices")).toBeNull();
  });
});
