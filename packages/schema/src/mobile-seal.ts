// Keys, signatures and sealing for the phone app's channel and pushes. WebCrypto only. plan/57-phone-app.md.
import { b64u, PUSH_KINDS, type Push, unb64u, utf8 } from "./mobile.ts";

const subtle = crypto.subtle;
const ED = { name: "Ed25519" } as const;
const P256 = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGN_P256 = { name: "ECDSA", hash: "SHA-256" } as const;
const X = { name: "X25519" } as const;

/** Signs with an Ed25519 host key or a P-256 device key. P-256 signatures are raw r‖s, as WebCrypto makes them. */
export async function signText(key: CryptoKey, text: string): Promise<string> {
  const how = key.algorithm.name === "Ed25519" ? ED : SIGN_P256;
  return b64u(new Uint8Array(await subtle.sign(how, key, utf8(text))));
}

/** False for any key or signature that cannot be read, never a throw. */
export async function verifyHost(pub: string, text: string, sig: string): Promise<boolean> {
  try { return await subtle.verify(ED, await subtle.importKey("raw", unb64u(pub), ED, false, ["verify"]), unb64u(sig), utf8(text)); } catch { return false; }
}
export async function verifyDevice(pub: string, text: string, sig: string): Promise<boolean> {
  try { return await subtle.verify(SIGN_P256, await subtle.importKey("raw", unb64u(pub), P256, false, ["verify"]), unb64u(sig), utf8(text)); } catch { return false; }
}
/** A device key is an uncompressed P-256 point. */
export async function isDeviceKey(pub: string): Promise<boolean> {
  try { await subtle.importKey("raw", unb64u(pub), P256, false, ["verify"]); return unb64u(pub).length === 65; } catch { return false; }
}

/** The Mac's host key, with its private half to keep (PKCS #8, base64url). */
export async function newHostKey(): Promise<{ key: CryptoKey; pub: string; kept: string }> {
  const pair = await subtle.generateKey(ED, true, ["sign", "verify"]) as CryptoKeyPair;
  const pub = b64u(new Uint8Array(await subtle.exportKey("raw", pair.publicKey) as ArrayBuffer));
  const kept = b64u(new Uint8Array(await subtle.exportKey("pkcs8", pair.privateKey) as ArrayBuffer));
  return { key: await readHostKey(kept), pub, kept };
}
export const readHostKey = (kept: string): Promise<CryptoKey> => subtle.importKey("pkcs8", unb64u(kept), ED, false, ["sign"]);

export async function newDeviceKey(): Promise<{ key: CryptoKey; pub: string }> {
  const pair = await subtle.generateKey(P256, false, ["sign", "verify"]) as CryptoKeyPair;
  return { key: pair.privateKey, pub: b64u(new Uint8Array(await subtle.exportKey("raw", pair.publicKey) as ArrayBuffer)) };
}

/** One side's key for one session's handshake. */
export async function newExchange(): Promise<{ key: CryptoKey; pub: string }> {
  const pair = await subtle.generateKey(X, false, ["deriveBits"]) as CryptoKeyPair;
  return { key: pair.privateKey, pub: b64u(new Uint8Array(await subtle.exportKey("raw", pair.publicKey) as ArrayBuffer)) };
}

/** One AES-256-GCM key each way, from the two handshake keys, salted with the phone's nonce. */
export async function channelKeys(mine: CryptoKey, theirs: string, nonce: string): Promise<{ p2m: CryptoKey; m2p: CryptoKey }> {
  // Workers types call the field `$public`; every runtime reads `public`.
  const how = { name: "X25519", public: await subtle.importKey("raw", unb64u(theirs), X, false, []) };
  const bits = await subtle.deriveBits(how as never, mine, 256);
  const base = await subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  const way = (info: string) => subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: unb64u(nonce), info: utf8(info) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { p2m: await way("opal 1 p2m"), m2p: await way("opal 1 m2p") };
}

const ivOf = (n: bigint): Uint8Array<ArrayBuffer> => { const iv = new Uint8Array(12); new DataView(iv.buffer).setBigUint64(4, n); return iv; };

/** Seals one way of a channel. Each frame is an 8-byte counter and the sealed JSON, in base64url. */
export class Sealer {
  #n = 0n;
  #key: CryptoKey;
  constructor(key: CryptoKey) { this.#key = key; }
  async seal(message: unknown): Promise<string> {
    const n = ++this.#n;
    const sealed = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: ivOf(n) }, this.#key, utf8(JSON.stringify(message))));
    const frame = new Uint8Array(8 + sealed.length);
    new DataView(frame.buffer).setBigUint64(0, n);
    frame.set(sealed, 8);
    return b64u(frame);
  }
}

/** Opens the other way. A frame that was changed, or whose counter does not go up, is null. */
export class Opener {
  #last = 0n;
  #key: CryptoKey;
  constructor(key: CryptoKey) { this.#key = key; }
  async open<T = unknown>(frame: string): Promise<T | null> {
    try {
      const bytes = unb64u(frame);
      if (bytes.length < 8 + 16) return null;
      const n = new DataView(bytes.buffer).getBigUint64(0);
      if (n <= this.#last) return null;
      const plain = await subtle.decrypt({ name: "AES-GCM", iv: ivOf(n) }, this.#key, bytes.subarray(8));
      this.#last = n;
      return JSON.parse(new TextDecoder().decode(plain)) as T;
    } catch { return null; }
  }
}

async function pushKey(secret: string, mac: string, device: string): Promise<CryptoKey> {
  const base = await subtle.importKey("raw", unb64u(secret), "HKDF", false, ["deriveKey"]);
  return subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: utf8(`opal push|${mac}|${device}`) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** A push only that phone can open: its push key, bound to the Mac and the phone. */
export async function sealPush(secret: string, mac: string, device: string, push: Push): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8(`${mac}|${device}`) }, await pushKey(secret, mac, device), utf8(JSON.stringify(push))));
  const blob = new Uint8Array(12 + sealed.length);
  blob.set(iv);
  blob.set(sealed, 12);
  return b64u(blob);
}

export async function openPush(secret: string, mac: string, device: string, blob: string): Promise<Push | null> {
  try {
    const bytes = unb64u(blob);
    const plain = await subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(0, 12), additionalData: utf8(`${mac}|${device}`) }, await pushKey(secret, mac, device), bytes.subarray(12));
    const push = JSON.parse(new TextDecoder().decode(plain)) as Push;
    return PUSH_KINDS.includes(push.kind) && typeof push.title === "string" ? push : null;
  } catch { return null; }
}
