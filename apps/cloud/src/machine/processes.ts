// Long-running programs do not survive sleep. A hatchling registers the ones it needs; they restart on every wake.
import type { Sql } from "../store/sql.ts";
import { BIN } from "./env.ts";
import type { Machine } from "./machine.ts";

export type Supervised = { name: string; command: string; at: string };
const NAME = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const MAX = 8;

export const listSupervised = (sql: Sql): Supervised[] => sql.exec<Supervised>(`SELECT name, command, at FROM processes ORDER BY name`);

export function addSupervised(sql: Sql, name: string, command: string, now: Date): string | null {
  if (!NAME.test(name)) return "name: lowercase letters, digits, - and _ only";
  if (!command.trim() || command.length > 2000) return "command: 1 to 2000 characters";
  const known = listSupervised(sql);
  if (known.length >= MAX && !known.some((p) => p.name === name)) return `at most ${MAX} supervised programs`;
  sql.exec(`INSERT INTO processes (name, command, at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET command = excluded.command, at = excluded.at`, name, command, now.toISOString());
  return null;
}

export const removeSupervised = (sql: Sql, name: string): boolean => sql.exec(`DELETE FROM processes WHERE name = ? RETURNING name`, name).length > 0;

/** egg-spawn does nothing for a program that is already up, so this is safe to call on every wake. */
export async function startSupervised(machine: Machine, sql: Sql): Promise<void> {
  for (const program of listSupervised(sql)) await machine.detach([`${BIN}/egg-spawn`, "start", program.name, program.command]);
}

export const stopSupervised = (machine: Machine, name: string): Promise<number> => machine.detach([`${BIN}/egg-spawn`, "stop", name]);
