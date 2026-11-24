// A throwaway SQLite for tests, behind the same seam the Durable Object uses.
import { DatabaseSync } from "node:sqlite";
import { Hatchling } from "@egg/schema";
import { migrate, type Sql } from "../src/store/sql.ts";
import { migrateVault } from "../src/store/vault.ts";

export function memoryDb(): Sql {
  const db = new DatabaseSync(":memory:");
  const sql: Sql = { exec: (query, ...params) => db.prepare(query).all(...(params as never[])) as never[] };
  migrate(sql);
  migrateVault(sql);
  return sql;
}

export const pip: Hatchling = Hatchling.parse({
  id: "h_prices", name: "Pip", job: "Keep supplier prices current", kind: "researcher", runs: "cloud+local", schedule: "daily 07:00",
  scope: { read: ["c_suppliers", "c_orders.f_total"], write: ["c_suppliers.f_price", "c_suppliers.f_checked"], definition: false, internet: ["example.com"] },
  approval: { auto: ["record.update"], ask: ["record.delete"] },
  budget: { tokensPerRun: 60000, runsPerDay: 1 },
  createdBy: "h_first", why: "Prices change more often than weekly",
});

export const at = (iso: string): Date => new Date(iso);
