// Vault values are encrypted before they are stored. The key comes from a worker secret and is never stored.
const encoder = new TextEncoder();
// A saved website session can exceed the argument limit of a single call (E9).
function b64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
const unb64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function keyFrom(secret: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: encoder.encode("egg-vault-v1"), info: encoder.encode("vault") },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  );
}

export type Sealed = { iv: string; ct: string };

/** The name is bound in, so a stored value cannot be moved under another name. */
export async function seal(secret: string, name: string, value: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(name) }, await keyFrom(secret), encoder.encode(value));
  return { iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}

/** null when the key changed or the stored value was altered. */
export async function open(secret: string, name: string, sealed: Sealed): Promise<string | null> {
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(sealed.iv), additionalData: encoder.encode(name) }, await keyFrom(secret), unb64(sealed.ct));
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}
