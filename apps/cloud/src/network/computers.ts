// Helpers' computers for copies of Opal with no cloud of their own (plan/50-shared-reach.md). The gate is an Opal
// account: a copy sends its session beside its own key, and each account may give so many helpers a computer.
import { SESSION_HEADER, type ComputerUsage } from "@egg/schema";
import type { Sql } from "../store/sql.ts";
import { liveFull } from "./router.ts";
import { readToken } from "./token.ts";

/** How many helpers' computers one account may have on the shared worker. */
export const MOST_COMPUTERS = 20;

/** Other copies on the account count toward the total, but their helpers stay private. */
export function computerUsage(sql: Sql, account: string, copy: string): ComputerUsage {
  const rows = sql.exec<{ object: string }>("SELECT object FROM computers WHERE account = ?", account);
  const prefix = copy + "-";
  return { used: rows.length, limit: MOST_COMPUTERS, helpers: rows.flatMap(({ object }) => object.startsWith(prefix) ? [object.slice(prefix.length)] : []) };
}

/** The account whose live, full session the request carries. null without one. */
export async function session(request: Request, env: Env): Promise<string | null> {
  const token = request.headers.get(SESSION_HEADER);
  if (!token || !env.EGG_VAULT_KEY) return null;
  return (await liveFull(env, await readToken(env.EGG_VAULT_KEY, token, new Date())))?.account.id ?? null;
}

export function migrateComputers(sql: Sql): void {
  sql.exec("CREATE TABLE IF NOT EXISTS computers (account TEXT NOT NULL, object TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (account, object))");
}

/** Counts a helper's computer against an account. False when it is new and the account has no room left. */
export function countComputer(sql: Sql, account: string, object: string, most: number, now: Date): boolean {
  if (sql.exec("SELECT 1 FROM computers WHERE account = ? AND object = ?", account, object).length) return true;
  const [row] = sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM computers WHERE account = ?", account);
  if ((row?.n ?? 0) >= most) return false;
  sql.exec("INSERT INTO computers (account, object, created) VALUES (?, ?, ?)", account, object, now.toISOString());
  return true;
}

/** A helper's computer was removed: its place is free again. */
export function dropComputer(sql: Sql, account: string, object: string): void {
  sql.exec("DELETE FROM computers WHERE account = ? AND object = ?", account, object);
}
