// ES256 tickets: a room signs one for a phone it knows, for five minutes. plan/57-phone-app.md, "Tickets".
import { b64u, randomB64u, unb64u, utf8 } from "@egg/schema/mobile";

const ALG = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGN = { name: "ECDSA", hash: "SHA-256" } as const;

export type TicketClaims = { iss: "opal-room"; aud: string; sub: string; iat: number; exp: number; ep: number; jti: string };
export type TicketKey = { kid: string; priv: CryptoKey; pub: CryptoKey; jwk: JsonWebKey };

const part = (value: unknown): string => b64u(utf8(JSON.stringify(value)));

/** A new key, and what the room keeps of it. */
export async function makeTicketKey(): Promise<{ key: TicketKey; kept: string }> {
  const pair = await crypto.subtle.generateKey(ALG, true, ["sign", "verify"]) as CryptoKeyPair;
  const priv = await crypto.subtle.exportKey("jwk", pair.privateKey) as JsonWebKey;
  const kid = randomB64u(8);
  return { key: await readTicketKey(JSON.stringify({ kid, priv })), kept: JSON.stringify({ kid, priv }) };
}

export async function readTicketKey(kept: string): Promise<TicketKey> {
  const { kid, priv } = JSON.parse(kept) as { kid: string; priv: JsonWebKey };
  const { d: _d, ...pubJwk } = priv;
  const jwk: JsonWebKey = { kty: pubJwk.kty, crv: pubJwk.crv, x: pubJwk.x, y: pubJwk.y };
  return {
    kid,
    priv: await crypto.subtle.importKey("jwk", priv, ALG, false, ["sign"]),
    pub: await crypto.subtle.importKey("jwk", { ...jwk, ext: true }, ALG, true, ["verify"]),
    jwk: { ...jwk, kid, alg: "ES256", use: "sig" } as JsonWebKey,
  };
}

export async function signTicket(key: TicketKey, claims: TicketClaims): Promise<string> {
  const head = `${part({ alg: "ES256", typ: "JWT", kid: key.kid })}.${part(claims)}`;
  return `${head}.${b64u(new Uint8Array(await crypto.subtle.sign(SIGN, key.priv, utf8(head))))}`;
}

/** The claims of a ticket this key signed, or null. Time and epoch are the caller's to check. */
export async function readTicket(key: TicketKey, ticket: string): Promise<TicketClaims | null> {
  try {
    const [h, c, s] = ticket.split(".");
    if (!h || !c || !s) return null;
    const head = JSON.parse(new TextDecoder().decode(unb64u(h))) as { alg?: string; kid?: string };
    if (head.alg !== "ES256" || head.kid !== key.kid) return null;
    if (!(await crypto.subtle.verify(SIGN, key.pub, unb64u(s), utf8(`${h}.${c}`)))) return null;
    return JSON.parse(new TextDecoder().decode(unb64u(c))) as TicketClaims;
  } catch { return null; }
}
