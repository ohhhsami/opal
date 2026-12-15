// What must be cleared before a helper can save its computer or begin another task (E7–E9).
import { getMeta, setMeta, type Sql } from "./sql.ts";

type Open = { site: string; domains: string[]; origins: string[] };
const OPEN = "logins.open";
export const openedLogins = (sql: Sql) => getMeta<Open[]>(sql, OPEN) ?? [];
export const clearedLogins = (sql: Sql, cleared?: Open[]) =>
  setMeta(sql, OPEN, cleared ? openedLogins(sql).filter(l => !cleared.some(c => c.site === l.site)) : []);

/** A renewed session may have fewer origins. Every origin used since the last cleanup must still go. */
export function rememberLogin(sql: Sql, login: Open): void {
  const list = openedLogins(sql);
  const previous = list.find(l => l.site === login.site);
  const domains = [...new Set([...previous?.domains ?? [], ...login.domains])];
  const origins = [...new Set([...previous?.origins ?? [], ...login.origins])];
  setMeta(sql, OPEN, [...list.filter(l => l.site !== login.site), { site: login.site, domains, origins }]);
}
