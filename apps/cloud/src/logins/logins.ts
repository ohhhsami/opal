// Logins, for the Hub (plan/47-logins.md). Each site's session is sealed under a seal name of its own, with the
// domains it covers beside it. It is opened only for a login the owner said Once to. Never a password.
import { LOGINS_MAX, sessionFor, siteOf, type LoginPut, type LoginSession, type LoginShown, type LoginsState } from "@egg/schema";
import type { Sql } from "../store/sql.ts";
import type { Sealed } from "../vault-crypto.ts";

export type LoginsDeps = {
  sql: Sql;
  seal(name: string, value: string): Promise<Sealed>;
  open(name: string, sealed: Sealed): Promise<string | null>;
  now(): Date;
};
type Row = { site: string; domains: string; at: string; iv: string; ct: string };

const sealName = (site: string): string => `login:${site}`;
const shown = (r: Row): LoginShown => ({ site: r.site, domains: JSON.parse(r.domains) as string[], at: r.at });

export function migrateLogins(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS logins (site TEXT PRIMARY KEY, domains TEXT NOT NULL, at TEXT NOT NULL, iv TEXT NOT NULL, ct TEXT NOT NULL)`);
}

export class Logins {
  readonly #d: LoginsDeps;
  constructor(deps: LoginsDeps) {
    this.#d = deps;
    migrateLogins(deps.sql);
  }

  list(): LoginShown[] { return this.#d.sql.exec<Row>(`SELECT site, domains, at FROM logins ORDER BY site`).map(shown); }

  state(): LoginsState { return { logins: this.list() }; }

  find(site: string): LoginShown | null {
    const row = this.#d.sql.exec<Row>(`SELECT site, domains, at FROM logins WHERE site = ?`, site)[0];
    return row ? shown(row) : null;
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
    if (!known && this.list().length >= LOGINS_MAX) return { error: `${LOGINS_MAX} logins is the most` };
    const sealed = await this.#d.seal(sealName(site), JSON.stringify(session));
    this.#d.sql.exec(`INSERT OR REPLACE INTO logins (site, domains, at, iv, ct) VALUES (?, ?, ?, ?, ?)`,
      site, JSON.stringify(domains), this.#d.now().toISOString(), sealed.iv, sealed.ct);
    return this.state();
  }

  remove(site: string): LoginsState {
    this.#d.sql.exec(`DELETE FROM logins WHERE site = ?`, site);
    return this.state();
  }

  /** The session itself. Only the run's side calls this, after the owner's Once. */
  async open(site: string): Promise<{ login: LoginShown; session: LoginSession } | { error: string }> {
    const row = this.#d.sql.exec<Row>(`SELECT * FROM logins WHERE site = ?`, site)[0];
    if (!row) return { error: `No login for ${site}. The owner signs in on it in Settings, Apps.` };
    const text = await this.#d.open(sealName(site), { iv: row.iv, ct: row.ct });
    if (text === null) return { error: `The login for ${site} could not be opened. The owner signs in again in Settings, Apps.` };
    return { login: shown(row), session: JSON.parse(text) as LoginSession };
  }
}
