// A session is a signed token, checked with no lookup: account id, name, expiry and what it may do.
// "full" publishes and changes; "visit" only opens things, for a page inside Egg.
import { OPAL_ORIGIN, type Account } from "@egg/schema";

export type Scope = "full" | "visit";
export type Claims = { account: Account; scope: Scope; expires: number; issued: number };

export const FULL_MS = 30 * 24 * 60 * 60 * 1000;
export const VISIT_MS = 12 * 60 * 60 * 1000;
// A private link on a subdomain cannot set the public account's cookie.
const cookieName = (url: URL): string => url.origin === OPAL_ORIGIN ? "__Host-egg_session" : "egg_session";

const encoder = new TextEncoder();
const b64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const keys = new Map<string, Promise<CryptoKey>>();
function keyFrom(secret: string): Promise<CryptoKey> {
  let key = keys.get(secret);
  if (!key) {
    key = crypto.subtle.importKey("raw", encoder.encode(`egg-network-session-v1:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
    keys.set(secret, key);
  }
  return key;
}

export async function signToken(secret: string, account: Account, scope: Scope, now: Date): Promise<string> {
  const expires = now.getTime() + (scope === "full" ? FULL_MS : VISIT_MS);
  const body = b64url(encoder.encode(JSON.stringify({ a: account.id, n: account.name, s: scope, x: expires, i: now.getTime() })));
  const mac = await crypto.subtle.sign("HMAC", await keyFrom(secret), encoder.encode(body));
  return `v1.${body}.${b64url(new Uint8Array(mac))}`;
}

/** null when it is not ours, was altered or has run out. */
export async function readToken(secret: string, token: string | null | undefined, now: Date): Promise<Claims | null> {
  const parts = (token ?? "").split(".");
  if (parts.length !== 3 || parts[0] !== "v1" || !secret) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await keyFrom(secret), unb64url(parts[2]!), encoder.encode(parts[1]!));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(unb64url(parts[1]!))) as { a: string; n: string; s: Scope; x: number; i?: number };
    if (typeof p.a !== "string" || typeof p.n !== "string" || typeof p.x !== "number" || p.x < now.getTime()) return null;
    return { account: { id: p.a, name: p.n }, scope: p.s === "full" ? "full" : "visit", expires: p.x, issued: p.i ?? 0 };
  } catch {
    return null;
  }
}

/** Who is asking: a bearer, else a visiting token in ?t= on a socket, else the cookie. What is sent on purpose comes before what rides along. */
export async function whoAsks(secret: string, request: Request, now: Date): Promise<Claims | null> {
  const bearer = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  const url = new URL(request.url);
  const query = url.searchParams.get("t");
  const cookie = new RegExp(`(?:^|;\\s*)${cookieName(url)}=([^;]+)`).exec(request.headers.get("Cookie") ?? "")?.[1];
  const sent = await readToken(secret, bearer, now);
  if (sent) return sent;
  // An address can end up in a log, so only a short visiting token is taken from one.
  const visiting = await readToken(secret, query, now);
  if (visiting?.scope === "visit") return visiting;
  return readToken(secret, cookie, now);
}

export const sessionCookie = (token: string, url: URL): string =>
  `${cookieName(url)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(FULL_MS / 1000)}${url.protocol === "https:" ? "; Secure" : ""}`;
export const clearCookie = (url: URL): string => `${cookieName(url)}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${url.protocol === "https:" ? "; Secure" : ""}`;

/** 16 characters from an alphabet that is safe in an address: 80 bits, not to be guessed. */
export function randomId(length = 16): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (b) => alphabet[b & 31]).join("");
}

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return b64url(new Uint8Array(digest));
}
