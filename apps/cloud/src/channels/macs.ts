// Several Macs may run Opal on one cloud. A chat message, and what a cloud half proposed, goes to one of them: the Mac
// the owner used last while it is connected, else the one connected most recently. plan/23-channels.md, "Several Macs".
import { getMeta, setMeta } from "../store/contacts.ts";
import type { Sql } from "../store/sql.ts";

/** A nudge socket as the hub keeps it: which Mac is behind it, when known, and when it opened. */
export type MacSocket<S> = { socket: S; mac: string | null; at: number };

const CHOSEN = "chat:mac";

export const chosenMac = (sql: Sql): string | null => getMeta(sql, CHOSEN);

/** The owner used Opal on this Mac. */
export function chooseMac(sql: Sql, mac: string | null): void {
  if (mac && chosenMac(sql) !== mac) setMeta(sql, CHOSEN, mac);
}

/** The one socket a chat message, an inbox nudge or an approval goes to, or null when none is open. */
export function pickMac<S>(open: MacSocket<S>[], chosen: string | null): MacSocket<S> | null {
  const newest = (list: MacSocket<S>[]) => list.reduce<MacSocket<S> | null>((best, s) => (!best || s.at >= best.at ? s : best), null);
  return newest(open.filter((s) => chosen && s.mac === chosen)) ?? newest(open);
}

/** Whether this Mac takes what a cloud half proposed and no Mac has taken: it is the one picked, or none is. */
export function mayTake<S>(picked: MacSocket<S> | null, mac: string): boolean {
  return !picked || picked.mac === null || picked.mac === mac;
}
