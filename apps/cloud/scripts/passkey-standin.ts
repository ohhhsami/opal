// A passkey that lives in a script, for walking the sign-in without a person: an ES256 key that answers the
// WebAuthn ceremonies the way a platform authenticator does. For tests against a local worker only.
import { createHash, randomBytes, webcrypto } from "node:crypto";

const b64url = (b: Uint8Array | ArrayBuffer): string => Buffer.from(b as ArrayBuffer).toString("base64url");
const sha = (b: Uint8Array | string): Buffer => createHash("sha256").update(b).digest();

export async function authenticator(base: string) {
  const rpId = new URL(base).hostname;
  const pair = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await webcrypto.subtle.exportKey("jwk", pair.publicKey);
  const id = randomBytes(16);
  let counter = 0;
  const clientData = (type: string, challenge: string): Buffer => Buffer.from(JSON.stringify({ type, challenge, origin: base, crossOrigin: false }));
  const head = (flags: number): Buffer => {
    const count = Buffer.alloc(4);
    count.writeUInt32BE(++counter);
    return Buffer.concat([sha(rpId), Buffer.from([flags]), count]);
  };
  return {
    create(options: any) {
      const cose = Buffer.concat([Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20]), Buffer.from(jwk.x!, "base64url"), Buffer.from([0x22, 0x58, 0x20]), Buffer.from(jwk.y!, "base64url")]);
      const authData = Buffer.concat([head(0x45), Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]);
      const attestation = Buffer.concat([Buffer.from([0xa3, 0x63]), Buffer.from("fmt"), Buffer.from([0x64]), Buffer.from("none"), Buffer.from([0x67]), Buffer.from("attStmt"), Buffer.from([0xa0, 0x68]), Buffer.from("authData"), Buffer.from([0x58, authData.length]), authData]);
      return { id: b64url(id), rawId: b64url(id), type: "public-key", clientExtensionResults: {}, authenticatorAttachment: "platform", response: { clientDataJSON: b64url(clientData("webauthn.create", options.challenge)), attestationObject: b64url(attestation), transports: ["internal"] } };
    },
    async get(options: any, userHandle: string, flags = 0x05) {
      const data = clientData("webauthn.get", options.challenge);
      const authData = head(flags);
      const raw = Buffer.from(await webcrypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, Buffer.concat([authData, sha(data)])));
      const int = (b: Buffer): Buffer => { let v = b; while (v.length > 1 && v[0] === 0 && !(v[1]! & 0x80)) v = v.subarray(1); if (v[0]! & 0x80) v = Buffer.concat([Buffer.from([0]), v]); return Buffer.concat([Buffer.from([0x02, v.length]), v]); };
      const body = Buffer.concat([int(raw.subarray(0, 32)), int(raw.subarray(32))]);
      const signature = Buffer.concat([Buffer.from([0x30, body.length]), body]);
      return { id: b64url(id), rawId: b64url(id), type: "public-key", clientExtensionResults: {}, authenticatorAttachment: "platform", response: { clientDataJSON: b64url(data), authenticatorData: b64url(authData), signature: b64url(signature), userHandle } };
    },
  };
}

