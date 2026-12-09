// Signing in to an app's MCP server, with the worker as the OAuth client (plan/58-connections.md): discovery from
// the server's 401 (RFC 9728, then RFC 8414 or OpenID), Opal's client metadata document or dynamic registration,
// PKCE with S256 and the `resource` parameter on both requests (RFC 8707).

type Json = Record<string, unknown>;
const asRecord = (x: unknown): Json | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Json) : null);
const str = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
const WAIT_MS = 15_000;

/** What the worker needs from an authorization server. */
export type AuthServer = { issuer: string; authorize: string; token: string; register: string | null; cimd: boolean; scopes: string[] };
/** The server needs a sign-in, from this authorization server, for this resource. */
export type Found = { resource: string; server: AuthServer; scope: string | null };
/** How the worker is known to the authorization server. */
export type Client = { id: string; secret: string | null };
export type Tokens = { access: string; refresh: string | null; expires: number | null };

const b64u = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const randomText = (n = 32): string => b64u(crypto.getRandomValues(new Uint8Array(n)));
export async function challengeOf(verifier: string): Promise<string> {
  return b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}

/** One parameter of a WWW-Authenticate challenge: resource_metadata="…", scope="…". */
export function challengeParam(header: string | null, name: string): string | null {
  if (!header) return null;
  const m = new RegExp(`(?:^|[\\s,])${name}\\s*=\\s*(?:"([^"]*)"|([^\\s,]+))`, "i").exec(header);
  return m ? (m[1] ?? m[2] ?? null) : null;
}

/** The well-known addresses for a path-bearing URL: with the path after the well-known part, then at the root. */
const wellKnown = (url: URL, name: string): string[] => {
  const path = url.pathname.replace(/\/$/, "");
  return [...(path ? [`${url.origin}/.well-known/${name}${path}`] : []), `${url.origin}/.well-known/${name}`];
};

async function getJson(fetcher: typeof fetch, url: string): Promise<Json | null> {
  try {
    const answer = await fetcher(url, { headers: { Accept: "application/json" }, redirect: "follow", signal: AbortSignal.timeout(WAIT_MS) });
    if (!answer.ok) return null;
    return asRecord(await answer.json());
  } catch {
    return null;
  }
}

/** Reads the authorization server's metadata. The issuer it names must be the one asked for. */
export async function authServer(fetcher: typeof fetch, issuer: string): Promise<AuthServer | null> {
  let url: URL;
  try { url = new URL(issuer); } catch { return null; }
  const path = url.pathname.replace(/\/$/, "");
  const tries = [
    ...wellKnown(url, "oauth-authorization-server"),
    ...(path ? [`${url.origin}/.well-known/openid-configuration${path}`, `${url.origin}${path}/.well-known/openid-configuration`] : [`${url.origin}/.well-known/openid-configuration`]),
  ];
  for (const at of [...new Set(tries)]) {
    const m = await getJson(fetcher, at);
    if (!m) continue;
    const authorize = str(m.authorization_endpoint), token = str(m.token_endpoint);
    if (!authorize || !token || !https(authorize) || !https(token)) continue;
    if (str(m.issuer) && str(m.issuer)!.replace(/\/$/, "") !== issuer.replace(/\/$/, "")) continue;
    const methods = Array.isArray(m.code_challenge_methods_supported) ? m.code_challenge_methods_supported : null;
    if (methods && !methods.includes("S256")) return null;
    return {
      issuer: str(m.issuer) ?? issuer, authorize, token,
      register: str(m.registration_endpoint) && https(str(m.registration_endpoint)!) ? str(m.registration_endpoint) : null,
      cimd: m.client_id_metadata_document_supported === true,
      scopes: Array.isArray(m.scopes_supported) ? m.scopes_supported.filter((x): x is string => typeof x === "string").slice(0, 40) : [],
    };
  }
  return null;
}

const https = (u: string): boolean => /^https:\/\//.test(u) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(u);

/**
 * From a server's 401: its protected resource metadata, then its authorization server. A server with no metadata
 * at all is taken to be its own authorization server, as the first revisions had it.
 */
export async function discover(fetcher: typeof fetch, serverUrl: string, challenge: string | null): Promise<Found | null> {
  const url = new URL(serverUrl);
  const named = challengeParam(challenge, "resource_metadata");
  let prm: Json | null = null;
  for (const at of named ? [named, ...wellKnown(url, "oauth-protected-resource")] : wellKnown(url, "oauth-protected-resource")) {
    prm = await getJson(fetcher, at);
    if (prm) break;
  }
  const servers = Array.isArray(prm?.authorization_servers) ? prm!.authorization_servers.filter((x): x is string => typeof x === "string") : [];
  const issuer = servers[0] ?? url.origin;
  const server = await authServer(fetcher, issuer);
  if (!server) return null;
  const resource = str(prm?.resource) ?? `${url.origin}${url.pathname}`;
  const supported = Array.isArray(prm?.scopes_supported) ? prm!.scopes_supported.filter((x): x is string => typeof x === "string") : server.scopes;
  const scope = challengeParam(challenge, "scope") ?? (supported.length ? supported.join(" ") : null);
  return { resource, server, scope };
}

/** Opal's client metadata document: its address is the client id. */
export const clientDocument = (clientUrl: string, back: string): Json => ({
  client_id: clientUrl, client_name: "Opal", client_uri: new URL(clientUrl).origin,
  redirect_uris: [back], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none",
});

/** The client: the metadata document where it is taken, else one registered now, else none. */
export async function clientFor(fetcher: typeof fetch, server: AuthServer, clientUrl: string, back: string): Promise<Client | null> {
  if (server.cimd && /^https:\/\//.test(clientUrl)) return { id: clientUrl, secret: null };
  if (!server.register) return null;
  try {
    const answer = await fetcher(server.register, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, signal: AbortSignal.timeout(WAIT_MS),
      body: JSON.stringify({ client_name: "Opal", redirect_uris: [back], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }),
    });
    const m = answer.ok ? asRecord(await answer.json()) : null;
    const id = str(m?.client_id);
    return id ? { id, secret: str(m?.client_secret) } : null;
  } catch {
    return null;
  }
}

export function authorizeUrl(found: Found, client: Client, back: string, state: string, challenge: string): string {
  const u = new URL(found.server.authorize);
  const q = u.searchParams;
  q.set("response_type", "code");
  q.set("client_id", client.id);
  q.set("redirect_uri", back);
  q.set("state", state);
  q.set("code_challenge", challenge);
  q.set("code_challenge_method", "S256");
  q.set("resource", found.resource);
  if (found.scope) q.set("scope", found.scope);
  return u.toString();
}

/** Asks the token address. The `resource` goes with every request. */
export async function tokenRequest(fetcher: typeof fetch, token: string, client: Client, resource: string, fields: Record<string, string>, now: number): Promise<Tokens | { error: string }> {
  const body = new URLSearchParams({ ...fields, client_id: client.id, resource });
  if (client.secret) body.set("client_secret", client.secret);
  let m: Json | null = null;
  let status = 0;
  try {
    const answer = await fetcher(token, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: body.toString(), signal: AbortSignal.timeout(WAIT_MS) });
    status = answer.status;
    m = asRecord(await answer.json().catch(() => null));
  } catch (cause) {
    return { error: cause instanceof Error ? cause.message : String(cause) };
  }
  const access = str(m?.access_token);
  if (!access) return { error: str(m?.error_description) ?? str(m?.error) ?? `refused (${status})` };
  const expiresIn = typeof m?.expires_in === "number" ? m.expires_in : Number(m?.expires_in) || null;
  return { access, refresh: str(m?.refresh_token) ?? fields.refresh_token ?? null, expires: expiresIn ? now + expiresIn * 1000 : null };
}
