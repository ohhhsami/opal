// The signatures chat platforms use, with the runtime's own crypto: a keyed hash over the call, or a signed token
// checked against the platform's published keys.
import { sameSecret } from "../auth.ts";

const enc = new TextEncoder();
export const hex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const base64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
export const base64url = (bytes: Uint8Array): string => base64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export async function hmac(hash: "SHA-1" | "SHA-256", key: string, data: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(data)));
}

/** Compares a signature the caller sent with the one expected, in constant time. */
export const sameSig = (sent: string | undefined, expected: string): Promise<boolean> => (sent ? sameSecret(sent, expected) : Promise.resolve(false));

/**
 * Standard Webhooks (standardwebhooks.com), which OpenAI signs its webhooks with: a keyed SHA-256 over
 * "id.timestamp.body". The key is the secret's base64 part. A call more than five minutes old is refused.
 */
export async function standardWebhook(secret: string, headers: Record<string, string>, body: string, now: number): Promise<boolean> {
  const id = headers["webhook-id"], stamp = headers["webhook-timestamp"], sent = headers["webhook-signature"];
  const seconds = Number(stamp);
  if (!id || !stamp || !sent || !Number.isFinite(seconds) || Math.abs(now / 1000 - seconds) > 300) return false;
  let key: Uint8Array<ArrayBuffer>;
  try { key = secret.startsWith("whsec_") ? fromBase64(secret.slice(6)) : new Uint8Array(enc.encode(secret)); } catch { return false; }
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = base64(new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(`${id}.${stamp}.${body}`))));
  // A secret being rotated signs twice: any one matching is enough.
  for (const part of sent.split(" ")) {
    const [version, sig] = part.split(",");
    if (version === "v1" && sig && (await sameSecret(sig, expected))) return true;
  }
  return false;
}

export type Claims = Record<string, unknown> & { iss?: string; aud?: string | string[]; exp?: number; nbf?: number };
type Jwk = JsonWebKey & { kid?: string };
type Keys = { at: number; keys: Jwk[] };
const KEYS_MS = 6 * 3600_000;
const cache = new Map<string, Keys>();

async function keysAt(url: string, fetcher: typeof fetch, now: number, fresh: boolean): Promise<Jwk[]> {
  const held = cache.get(url);
  if (held && !fresh && now - held.at < KEYS_MS) return held.keys;
  const response = await fetcher(url);
  const data = (await response.json().catch(() => null)) as { keys?: Jwk[] } | null;
  const keys = Array.isArray(data?.keys) ? data.keys : [];
  if (keys.length) cache.set(url, { at: now, keys });
  return keys;
}

/**
 * Checks an RS256 token against the keys published at `jwks`. Returns its claims, or null. The caller says who
 * must have issued it and for whom. A key not seen before is looked for once more: platforms rotate them.
 */
export async function verifyJwt(token: string, want: { jwks: string; issuers: string[]; audience: string }, fetcher: typeof fetch = fetch, now = Date.now()): Promise<Claims | null> {
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) return null;
  let header: { alg?: string; kid?: string };
  let claims: Claims;
  try {
    header = JSON.parse(new TextDecoder().decode(fromBase64(h))) as typeof header;
    claims = JSON.parse(new TextDecoder().decode(fromBase64(p))) as Claims;
  } catch { return null; }
  if (header.alg !== "RS256") return null;
  const seconds = now / 1000;
  if (typeof claims.exp !== "number" || claims.exp < seconds - 300) return null;
  if (typeof claims.nbf === "number" && claims.nbf > seconds + 300) return null;
  if (!claims.iss || !want.issuers.includes(claims.iss)) return null;
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(want.audience)) return null;
  for (const fresh of [false, true]) {
    const keys = await keysAt(want.jwks, fetcher, now, fresh).catch((): Jwk[] => []);
    const jwk = keys.find((k) => k.kid === header.kid && k.kty === "RSA");
    if (!jwk) continue;
    try {
      const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
      return (await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, fromBase64(s), enc.encode(`${h}.${p}`))) ? claims : null;
    } catch { return null; }
  }
  return null;
}

/** Signs an RS256 token with a private key in PEM (PKCS 8), as a Google service account's key file holds it. */
export async function signJwt(pem: string, claims: Record<string, unknown>, kid?: string): Promise<string> {
  const der = fromBase64(pem.replace(/-----[A-Z ]+-----/g, "").replace(/\\n/g, "").replace(/\s+/g, ""));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const head = base64url(enc.encode(JSON.stringify({ alg: "RS256", typ: "JWT", ...(kid ? { kid } : {}) })));
  const body = base64url(enc.encode(JSON.stringify(claims)));
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(`${head}.${body}`)));
  return `${head}.${body}.${base64url(sig)}`;
}

/** For tests: forget the keys held. */
export const forgetKeys = (): void => cache.clear();
