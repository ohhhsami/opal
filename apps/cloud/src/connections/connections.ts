// Apps connected from Opal's own catalog, for the Hub (plan/58-connections.md). Each sign-in is sealed under its own
// seal name; only the worker opens it, to call the app's MCP server. What a run may do is decided by its own object.
import { addressListing, CONNECTION_ACTION, CONNECTIONS_MAX, entryOf, type CatalogEntry, type ConnectionAdd, type ConnectionAdded, type ConnectionHow, type ConnectionShown, type ConnectionsState, type Listing, type SourceAction, type SourceArg, type SourceApp, type SourceRan } from "@egg/schema";
import { compactHeartbeatRead } from "@egg/schema";
import { asText } from "../channels/adapter.ts";
import type { Sql } from "../store/sql.ts";
import type { Sealed } from "../vault-crypto.ts";
import { McpClient, type Era, type Reply } from "./mcp-client.ts";
import { authorizeUrl, challengeOf, clientFor, discover, randomText, tokenRequest, type Client, type Tokens } from "./oauth.ts";

function argsOf(schema: unknown): SourceArg[] {
  const s = asRecord(schema);
  const required = Array.isArray(s?.required) ? s.required.map(String) : [];
  const typeOf = (p: Json): string => {
    if (Array.isArray(p.enum) && p.enum.length) return p.enum.slice(0, 12).map(String).join("|");
    if (p.type === "array") return `${typeOf(asRecord(p.items) ?? {})}[]`;
    return typeof p.type === "string" ? p.type : Array.isArray(p.anyOf) ? p.anyOf.map((x) => typeOf(asRecord(x) ?? {})).filter((x) => x !== "null").join("|") || "any" : "any";
  };
  const out: SourceArg[] = [];
  for (const [key, raw] of Object.entries(asRecord(s?.properties) ?? {})) {
    const p = asRecord(raw);
    if (!p) continue;
    out.push({ key, type: typeOf(p).slice(0, 80), required: required.includes(key), about: (asText(p.description) ?? asText(p.title) ?? "").replace(/\s+/g, " ").trim().slice(0, 160) });
  }
  return out.sort((a, b) => Number(b.required) - Number(a.required)).slice(0, 30);
}

export type ConnectionsDeps = {
  sql: Sql;
  seal(name: string, value: string): Promise<Sealed>;
  open(name: string, sealed: Sealed): Promise<string | null>;
  fetcher: typeof fetch;
  catalog: Listing[];
  now(): Date;
  changed(): void;
};
type Row = { slug: string; name: string; how: ConnectionHow; url: string; state: "on" | "again"; era: Era | null; at: string; iv: string; ct: string };
type Kept =
  | { kind: "oauth"; tokens: Tokens; client: Client; tokenUrl: string; resource: string }
  | { kind: "key"; headers: Record<string, string> }
  | { kind: "none" };
type Pending = { slug: string; name: string; how: ConnectionHow; url: string; verifier: string; client: Client; tokenUrl: string; issuer: string; resource: string; back: string; before: number };

/** How long a sign-in may take, from Add to coming back. */
export const PENDING_MS = 10 * 60_000;
/** A result past this is cut. */
export const RAN_MAX = 20_000;
/** How long an app's list of tools is kept. */
const TOOLS_MS = 5 * 60_000;
const TOOL_PAGES = 5;
const FOUND = 30;
const sealName = (slug: string): string => `connection:${slug}`;
const stateName = (state: string): string => `connect-state:${state}`;
const shown = (r: Row): ConnectionShown => ({ slug: r.slug, name: r.name, how: r.how, state: r.state, at: r.at, ...(r.how === "address" ? { url: r.url } : {}) });
const again = (name: string): string => `${name} needs signing in again. The owner does it in Settings, Apps.`;
const changed = { error: "The app connection has changed" };
type Json = Record<string, unknown>;
const asRecord = (x: unknown): Json | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Json) : null);

export function migrateConnections(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS connections (slug TEXT PRIMARY KEY, name TEXT NOT NULL, how TEXT NOT NULL, url TEXT NOT NULL, state TEXT NOT NULL, era TEXT, at TEXT NOT NULL, iv TEXT NOT NULL, ct TEXT NOT NULL)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS connection_pending (state TEXT PRIMARY KEY, at INTEGER NOT NULL, iv TEXT NOT NULL, ct TEXT NOT NULL)`);
  sql.exec("CREATE TABLE IF NOT EXISTS connection_clock (slug TEXT PRIMARY KEY, ms INTEGER NOT NULL)");
}

/** One of an MCP server's tools as an action. It reads only when the server says it only reads. */
export function toolAction(slug: string, appName: string, t: Json): SourceAction | null {
  const name = typeof t.name === "string" ? t.name : null;
  if (!name || !CONNECTION_ACTION.test(`${slug}.${name}`)) return null;
  const hints = asRecord(t.annotations) ?? {};
  const reads = hints.readOnlyHint === true && hints.destructiveHint !== true;
  const title = typeof t.title === "string" ? t.title : typeof hints.title === "string" ? hints.title : name;
  const does = (typeof t.description === "string" ? t.description : "").replace(/\s+/g, " ").trim().slice(0, 240);
  return { action: `${slug}.${name}`, app: slug, appName, name: title.slice(0, 60), does, args: argsOf(t.inputSchema), reads };
}

/** What a tool gave back, as text. Structured content when there is no text. */
export function ranOf(result: Json, heartbeatAction?: string): SourceRan {
  if (result.resultType === "input_required") return { ok: false, data: "The app asked for more input, which Opal does not give" };
  const content = Array.isArray(result.content) ? result.content : [];
  const texts = content.map((c) => asRecord(c)).filter((c) => c?.type === "text" && typeof c.text === "string").map((c) => c!.text as string);
  const data = texts.length ? texts.join("\n") : JSON.stringify(result.structuredContent ?? content);
  if (heartbeatAction && result.isError !== true) {
    try { return { ok: true, data: compactHeartbeatRead(heartbeatAction, data) }; }
    catch { return { ok: false, data: "This app returned unreadable items" }; }
  }
  const cut = data.length > RAN_MAX ? `${data.slice(0, RAN_MAX)}\n[cut at ${RAN_MAX} characters]` : data;
  return { ok: result.isError !== true, data: cut };
}

/** The catalog's listings matching the words, by name. Needs no hub: a copy that only looks makes none. */
export function catalogOf(listings: Listing[], query: string): CatalogEntry[] {
  const q = query.trim().toLowerCase();
  return listings.filter((l) => !q || l.name.toLowerCase().includes(q) || l.slug.includes(q)).map(entryOf).sort((a, b) => a.name.localeCompare(b.name));
}

export class Connections {
  readonly #d: ConnectionsDeps;
  // Legacy MCP servers can keep account state in a session. A probe or a new account gets a fresh client.
  readonly #clients = new Map<string, McpClient>();
  readonly #tools = new Map<string, { at: number; actions: SourceAction[] }>();
  constructor(deps: ConnectionsDeps) {
    this.#d = deps;
    migrateConnections(deps.sql);
  }

  catalog(query: string): CatalogEntry[] { return catalogOf(this.#d.catalog, query); }

  list(): ConnectionShown[] { return this.#rows().map(shown); }
  state(): ConnectionsState { return { connections: this.list() }; }
  has(slug: string): boolean { return !!this.#row(slug); }
  signedIn(): SourceApp[] { return this.#rows().filter((r) => r.state === "on").map((r) => ({ app: r.slug, name: r.name, logo: null, stamp: r.at })); }

  /** Starts connecting: the app's sign-in page, or connected at once when its server asks for none. */
  async add(input: ConnectionAdd, origin: string): Promise<ConnectionAdded | { error: string }> {
    const listing = "slug" in input ? this.#d.catalog.find((l) => l.slug === input.slug) : addressListing(input.url);
    if (!listing) return { error: "slug" in input ? "Not in the catalog" : "Not an address" };
    if (listing.auth.kind === "key") return { error: "Needs its key" };
    const how: ConnectionHow = "slug" in input ? "link" : "address";
    if (!this.has(listing.slug) && this.#rows().length >= CONNECTIONS_MAX) return { error: `${CONNECTIONS_MAX} apps is the most` };
    const before = this.#version(listing.slug);
    const probe = await new McpClient(this.#d.fetcher).request({ url: listing.url, headers: {}, era: null }, "tools/list");
    if (probe.ok) {
      return await this.#save(listing, how, { kind: "none" }, probe.era, before) ? this.state() : changed;
    }
    if (!("unauthorized" in probe)) return { error: `${listing.name}: ${probe.error}` };
    const found = await discover(this.#d.fetcher, listing.url, probe.challenge);
    if (!found) return { error: `${listing.name} has no sign-in Opal can use` };
    const back = `${origin}/connect/back`;
    const client = await clientFor(this.#d.fetcher, found.server, `${origin}/connect/client.json`, back);
    if (!client) return { error: `${listing.name} does not support this sign-in method.` };
    const verifier = randomText(48);
    const state = randomText(24);
    const pending: Pending = { slug: listing.slug, name: listing.name, how, url: listing.url, verifier, client, tokenUrl: found.server.token, issuer: found.server.issuer, resource: found.resource, back, before };
    const now = this.#d.now().getTime();
    this.#d.sql.exec(`DELETE FROM connection_pending WHERE at < ?`, now - PENDING_MS);
    const sealed = await this.#d.seal(stateName(state), JSON.stringify(pending));
    this.#d.sql.exec(`INSERT INTO connection_pending (state, at, iv, ct) VALUES (?, ?, ?, ?)`, state, now, sealed.iv, sealed.ct);
    return { link: authorizeUrl(found, client, back, state, await challengeOf(verifier)) };
  }

  /** The sign-in came back. The state is used once. */
  async back(state: string, code: string, iss: string | null): Promise<{ name: string } | { error: string }> {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(state) || !code) return { error: "Not connected" };
    const row = this.#d.sql.exec<{ at: number; iv: string; ct: string }>(`SELECT at, iv, ct FROM connection_pending WHERE state = ?`, state)[0];
    this.#d.sql.exec(`DELETE FROM connection_pending WHERE state = ?`, state);
    const now = this.#d.now().getTime();
    if (!row || row.at < now - PENDING_MS) return { error: "Not connected" };
    const text = await this.#d.open(stateName(state), { iv: row.iv, ct: row.ct });
    if (!text) return { error: "Not connected" };
    const p = JSON.parse(text) as Pending;
    if (this.#version(p.slug) !== p.before) return changed;
    if (iss && iss.replace(/\/$/, "") !== p.issuer.replace(/\/$/, "")) return { error: "Not connected" };
    const tokens = await tokenRequest(this.#d.fetcher, p.tokenUrl, p.client, p.resource, { grant_type: "authorization_code", code, redirect_uri: p.back, code_verifier: p.verifier }, now);
    if ("error" in tokens) return { error: `Not connected: ${tokens.error}`.slice(0, 200) };
    const listing: Listing = { slug: p.slug, name: p.name, category: "other", url: p.url, auth: { kind: "link" } };
    const saved = await this.#save(listing, p.how, { kind: "oauth", tokens, client: p.client, tokenUrl: p.tokenUrl, resource: p.resource }, this.#row(p.slug)?.era ?? null, p.before);
    return saved ? { name: p.name } : changed;
  }

  /** A key listing: the key goes in its header. Checked with the server before it is kept. */
  async putKey(slug: string, fields: Record<string, string>): Promise<ConnectionsState | { error: string }> {
    const listing = this.#d.catalog.find((l) => l.slug === slug);
    if (!listing || listing.auth.kind !== "key") return { error: "Not a key listing" };
    if (!this.has(slug) && this.#rows().length >= CONNECTIONS_MAX) return { error: `${CONNECTIONS_MAX} apps is the most` };
    const headers: Record<string, string> = {};
    for (const f of listing.auth.fields) {
      const value = fields[f.id]?.trim();
      if (!value || /[\r\n]/.test(value)) return { error: `Fill in ${f.label}` };
      headers[f.header] = `${f.prefix ?? ""}${value}`;
    }
    const before = this.#version(slug);
    const probe = await new McpClient(this.#d.fetcher).request({ url: listing.url, headers, era: null }, "tools/list");
    if (!probe.ok) return { error: "unauthorized" in probe ? `${listing.name} refused the key` : `${listing.name}: ${probe.error}` };
    return await this.#save(listing, "key", { kind: "key", headers }, probe.era, before) ? this.state() : changed;
  }

  remove(slug: string): ConnectionsState {
    if (this.has(slug)) this.#advance(slug);
    this.#d.sql.exec(`DELETE FROM connections WHERE slug = ?`, slug);
    this.#tools.delete(slug);
    this.#clients.delete(slug);
    this.#d.changed();
    return this.state();
  }

  /** What can be done in a connected app, those matching the words first. */
  async actions(slug: string, query: string, expected?: string): Promise<SourceAction[]> {
    if (expected && this.#row(slug)?.at !== expected) throw new Error(changed.error);
    const all = await this.#list(slug);
    if (expected && this.#row(slug)?.at !== expected) throw new Error(changed.error);
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return all.slice(0, FOUND);
    const score = (a: SourceAction): number => words.filter((w) => `${a.action} ${a.name} ${a.does}`.toLowerCase().includes(w)).length;
    return all.map((a) => [a, score(a)] as const).filter(([, s]) => s > 0).sort((x, y) => y[1] - x[1]).map(([a]) => a).slice(0, FOUND);
  }

  async action(id: string, expected?: string): Promise<SourceAction | null> {
    const m = CONNECTION_ACTION.exec(id);
    const row = m && this.#row(m[1]!);
    if (!row || row.state !== "on" || (expected && expected !== row.at)) return null;
    const found = (await this.#list(row.slug)).find(a => a.action === id);
    return found && this.#row(row.slug)?.at === row.at ? { ...found, stamp: row.at } : null;
  }

  async run(action: SourceAction, args: Record<string, unknown>, readApp?: string, stamp?: string): Promise<SourceRan> {
    const m = CONNECTION_ACTION.exec(action.action);
    const row = m ? this.#row(m[1]!) : null;
    if (!m || !row) return { ok: false, data: `Direct actions for ${action.appName} are unavailable. Check for a saved website sign-in.` };
    if (row.state !== "on" || (action.stamp && action.stamp !== row.at) || (stamp !== undefined && stamp !== row.at) ||
        (readApp && (readApp !== row.slug || row.at !== stamp || !action.reads))) {
      return { ok: false, data: "The app connection has changed" };
    }
    const reply = await this.#call(row, "tools/call", { name: m[2]!, arguments: args });
    if (!reply.ok) return { ok: false, data: "unauthorized" in reply ? again(row.name) : reply.error };
    const heartbeatAction = readApp === m[1] && ["github.list_notifications", "linear.list_issues"].includes(action.action) ? action.action : undefined;
    return ranOf(reply.result, heartbeatAction);
  }

  async #list(slug: string): Promise<SourceAction[]> {
    const row = this.#row(slug);
    if (!row) throw new Error(`No catalog connection for ${slug}. Check for a saved website sign-in.`);
    if (row.state !== "on") throw new Error(again(row.name));
    const kept = this.#tools.get(slug);
    const now = this.#d.now().getTime();
    if (kept && kept.at > now - TOOLS_MS) return kept.actions;
    const actions: SourceAction[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < TOOL_PAGES; page++) {
      const reply = await this.#call(row, "tools/list", cursor ? { cursor } : {});
      if (!reply.ok) throw new Error("unauthorized" in reply ? again(row.name) : reply.error);
      const tools = Array.isArray(reply.result.tools) ? reply.result.tools : [];
      for (const t of tools) {
        const a = asRecord(t) ? toolAction(slug, row.name, t as Json) : null;
        if (a) actions.push({ ...a, stamp: row.at });
      }
      cursor = typeof reply.result.nextCursor === "string" ? reply.result.nextCursor : null;
      if (!cursor) break;
    }
    if (this.#row(slug)?.at !== row.at) throw new Error(changed.error);
    this.#tools.set(slug, { at: now, actions });
    return actions;
  }

  /** Calls the server with the kept sign-in: refreshed before when it ran out, and once more after a 401. */
  async #call(row: Row, method: string, params: Json): Promise<Reply> {
    const text = await this.#d.open(sealName(row.slug), { iv: row.iv, ct: row.ct });
    if (!text) return { ok: false, unauthorized: true, challenge: null };
    let kept = JSON.parse(text) as Kept;
    const now = this.#d.now().getTime();
    if (kept.kind === "oauth" && kept.tokens.expires !== null && kept.tokens.expires < now + 60_000) {
      const renewed = await this.#refresh(row, kept);
      if (!renewed) return { ok: false, unauthorized: true, challenge: null };
      kept = renewed;
    }
    const current = () => this.#row(row.slug)?.at === row.at;
    if (!current()) return { ok: false, error: "The app connection has changed" };
    const client = this.#clients.get(row.slug) ?? new McpClient(this.#d.fetcher);
    this.#clients.set(row.slug, client);
    let reply = await client.request({ url: row.url, headers: headersOf(kept), era: row.era }, method, params);
    if (!reply.ok && "unauthorized" in reply && kept.kind === "oauth") {
      const renewed = await this.#refresh(row, kept);
      if (!renewed || !current()) return reply;
      client.forget(row.url);
      reply = await client.request({ url: row.url, headers: headersOf(renewed), era: row.era }, method, params);
    }
    if (!current()) return { ok: false, error: "The app connection has changed" };
    if (!reply.ok && "unauthorized" in reply) this.#mark(row.slug, "again");
    if (reply.ok && reply.era !== row.era) this.#d.sql.exec(`UPDATE connections SET era = ? WHERE slug = ?`, reply.era, row.slug);
    return reply;
  }

  async #refresh(row: Row, kept: Kept & { kind: "oauth" }): Promise<(Kept & { kind: "oauth" }) | null> {
    if (this.#row(row.slug)?.at !== row.at) return null;
    if (!kept.tokens.refresh) { this.#mark(row.slug, "again"); return null; }
    const tokens = await tokenRequest(this.#d.fetcher, kept.tokenUrl, kept.client, kept.resource, { grant_type: "refresh_token", refresh_token: kept.tokens.refresh }, this.#d.now().getTime());
    if (this.#row(row.slug)?.at !== row.at) return null;
    if ("error" in tokens) { this.#mark(row.slug, "again"); return null; }
    const next = { ...kept, tokens };
    const sealed = await this.#d.seal(sealName(row.slug), JSON.stringify(next));
    this.#d.sql.exec(`UPDATE connections SET iv = ?, ct = ?, state = 'on' WHERE slug = ? AND at = ?`, sealed.iv, sealed.ct, row.slug, row.at);
    return next;
  }

  #mark(slug: string, state: "on" | "again"): void {
    this.#d.sql.exec(`UPDATE connections SET state = ? WHERE slug = ?`, state, slug);
    this.#d.changed();
  }

  // Deletion advances the same clock as a save, even if there is no row when a late OAuth callback arrives.
  #version(slug: string): number {
    const version = this.#d.sql.exec<{ ms: number }>("SELECT ms FROM connection_clock WHERE slug = ?", slug)[0];
    if (version) return version.ms;
    const legacy = this.#row(slug);
    return legacy ? Date.parse(legacy.at) : 0;
  }

  #advance(slug: string): string {
    const ms = Math.max(this.#d.now().getTime(), this.#version(slug) + 1);
    this.#d.sql.exec("INSERT OR REPLACE INTO connection_clock (slug, ms) VALUES (?, ?)", slug, ms);
    return new Date(ms).toISOString();
  }

  async #save(listing: Listing, how: ConnectionHow, kept: Kept, era: Era | null, before: number): Promise<boolean> {
    const sealed = await this.#d.seal(sealName(listing.slug), JSON.stringify(kept));
    if (this.#version(listing.slug) !== before) return false;
    const at = this.#advance(listing.slug);
    this.#d.sql.exec(`INSERT OR REPLACE INTO connections (slug, name, how, url, state, era, at, iv, ct) VALUES (?, ?, ?, ?, 'on', ?, ?, ?, ?)`,
      listing.slug, listing.name, how, listing.url, era, at, sealed.iv, sealed.ct);
    this.#tools.delete(listing.slug);
    this.#clients.delete(listing.slug);
    this.#d.changed();
    return true;
  }

  #rows(): Row[] { return this.#d.sql.exec<Row>(`SELECT * FROM connections ORDER BY name`); }
  #row(slug: string): Row | null { return this.#d.sql.exec<Row>(`SELECT * FROM connections WHERE slug = ?`, slug)[0] ?? null; }
}

const headersOf = (kept: Kept): Record<string, string> =>
  kept.kind === "oauth" ? { Authorization: `Bearer ${kept.tokens.access}` } : kept.kind === "key" ? kept.headers : {};
