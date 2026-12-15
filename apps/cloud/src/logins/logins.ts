// Logins, for the Hub (plan/47-logins.md). Each site's session is sealed under a seal name of its own, with the
// domains it covers beside it. Helpers receive the session via the browser only. Never a password.
import { LOGINS_MAX, sessionFor, siteBinding, siteOf, type LoginPut, type LoginSession, type LoginShown, type LoginsState } from "@egg/schema";
import type { Sql } from "../store/sql.ts";
import type { Sealed } from "../vault-crypto.ts";

export type LoginsDeps = {
  sql: Sql;
  seal(name: string, value: string): Promise<Sealed>;
  open(name: string, sealed: Sealed): Promise<string | null>;
  now(): Date;
  changed(): void;
  stop(helper: string, run: string): Promise<void>;
};
type Row = { site: string; domains: string; at: string; binding: string | null; iv: string; ct: string };

const sealName = (site: string): string => `login:${site}`;
const shown = (r: Row): LoginShown => ({ site: r.site, domains: JSON.parse(r.domains) as string[], at: r.at, ...(r.binding ? { binding: r.binding } : {}) });

export function migrateLogins(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS login_clock (id INTEGER PRIMARY KEY, ms INTEGER NOT NULL)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS login_renewals (site TEXT PRIMARY KEY, previous TEXT NOT NULL)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS login_users (site TEXT, helper TEXT, run TEXT, PRIMARY KEY(site,helper))`);
  sql.exec(`CREATE TABLE IF NOT EXISTS logins (site TEXT PRIMARY KEY, domains TEXT NOT NULL, at TEXT NOT NULL, iv TEXT NOT NULL, ct TEXT NOT NULL)`);
  try { sql.exec("ALTER TABLE logins ADD COLUMN binding TEXT"); } catch { /* already there */ }
}

export class Logins {
  readonly #d: LoginsDeps;
  constructor(deps: LoginsDeps) {
    this.#d = deps;
    migrateLogins(deps.sql);
  }

  list(): LoginShown[] { return this.#d.sql.exec<Row>(`SELECT site, domains, at, binding FROM logins ORDER BY site`).map(shown); }

  state(): LoginsState { return { logins: this.list() }; }

  find(site: string): LoginShown | null {
    const row = this.#d.sql.exec<Row>(`SELECT site, domains, at, binding FROM logins WHERE site = ?`, site)[0];
    return row ? shown(row) : null;
  }

  /** Internal only. A new manual save can never satisfy a pending renewal (E9). */
  current(site: string) {
    const login = this.find(site);
    if (!login) return null;
    const previous = this.#d.sql.exec<{ previous: string }>("SELECT previous FROM login_renewals WHERE site = ?", site)[0]?.previous;
    return { ...login, renewedFrom: previous };
  }

  /** Seals a site's session, replacing the one before. Only the parts on the login's domains are kept. */
  async put(rawSite: string, input: LoginPut): Promise<LoginsState | { error: string }> {
    const site = siteOf(rawSite);
    if (!site) return { error: "Not a site" };
    const domains = [...new Set(input.domains.map((d) => siteOf(d)).filter((d): d is string => !!d))];
    if (!domains.length) return { error: "Not a site" };
    const session = sessionFor(input.session, domains);
    if (!session.cookies.length && !session.origins.length) return { error: "Not signed in" };
    const known = this.find(site);
    if (input.renewing !== undefined && input.renewing !== known?.at) return { error: "This sign-in was removed or replaced." };
    if (!known && this.list().length >= LOGINS_MAX) return { error: `${LOGINS_MAX} logins is the most` };
    const sealed = await this.#d.seal(sealName(site), JSON.stringify(session));
    if (this.find(site)?.at !== known?.at) return { error: "This sign-in changed while saving. Try again." };
    // Keep versions distinct across deletion and replacement, even on the same clock tick.
    const sql = this.#d.sql;
    const last = sql.exec<{ ms: number }>("SELECT ms FROM login_clock WHERE id = 1")[0]?.ms ?? 0;
    const ms = Math.max(this.#d.now().getTime(), last + 1, known ? Date.parse(known.at) + 1 : 0);
    sql.exec("INSERT OR REPLACE INTO login_clock (id, ms) VALUES (1, ?)", ms);
    if (input.renewing) sql.exec("INSERT OR REPLACE INTO login_renewals (site, previous) VALUES (?, ?)", site, input.renewing);
    else sql.exec("DELETE FROM login_renewals WHERE site = ?", site);
    // Renewals advance the saved session version while preserving the manual sign-in (E9).
    const binding = input.renewing ? known?.binding ?? input.renewing : null;
    const at = new Date(ms).toISOString();
    sql.exec(`INSERT OR REPLACE INTO logins (site, domains, at, binding, iv, ct) VALUES (?, ?, ?, ?, ?, ?)`,
      site, JSON.stringify(domains), at, binding, sealed.iv, sealed.ct);
    // This Mac may only renew the sign-in it saved. Never return a later Mac's binding.
    const saved = this.state();
    this.#d.changed();
    if (known && !input.renewing) {
      await this.#stopUsers(site);
      const current = this.find(site);
      if (!current || siteBinding(current).at !== at) return { error: "This sign-in changed while saving. Try again." };
    }
    return saved;
  }

  async revoke(site: string): Promise<LoginsState> {
    this.#d.sql.exec("DELETE FROM login_renewals WHERE site = ?", site);
    this.#d.sql.exec(`DELETE FROM logins WHERE site = ?`, site);
    this.#d.changed();
    await this.#stopUsers(site);
    return this.state();
  }

  /** Stop only a run that actually received this site's sign-in. A later run is independent. */
  async #stopUsers(site: string): Promise<void> {
    const sql = this.#d.sql;
    const users = sql.exec<{ helper: string; run: string }>("SELECT helper, run FROM login_users WHERE site = ?", site);
    await Promise.all(users.map(async ({ helper, run }) => {
      await this.#d.stop(helper, run);
      sql.exec("DELETE FROM login_users WHERE site = ? AND helper = ? AND run = ?", site, helper, run);
    }));
  }

  /** The session itself. Only the worker calls this for a permitted site and run. */
  async open(site: string, user?: { helper: string; run: string; version?: string }): Promise<{ login: LoginShown; session: LoginSession } | { error: string }> {
    const row = this.#d.sql.exec<Row>(`SELECT * FROM logins WHERE site = ?`, site)[0];
    if (!row) return { error: `No login for ${site}. The owner signs in on it in Settings, Apps.` };
    const text = await this.#d.open(sealName(site), { iv: row.iv, ct: row.ct });
    if (text === null) return { error: `The login for ${site} could not be opened. The owner signs in again in Settings, Apps.` };
    if (this.find(site)?.at !== row.at || (user?.version && user.version !== row.at)) return { error: "The saved sign-in changed. Check the current account in Apps." };
    if (user) this.#d.sql.exec("INSERT OR REPLACE INTO login_users (site, helper, run) VALUES (?, ?, ?)", site, user.helper, user.run);
    return { login: shown(row), session: JSON.parse(text) as LoginSession };
  }
}
