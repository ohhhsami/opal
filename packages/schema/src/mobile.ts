// The phone app's reach to the Mac: what the Mac, its room on the worker and a phone say to each other, and the
// texts each of them signs. WebCrypto only, so the same code runs in Node, a worker and a phone. plan/57-phone-app.md.

/** A pairing code lives this long, and is used once. */
export const PAIR_MS = 5 * 60_000;
/** A ticket lets a phone into its Mac's room for this long. */
export const TICKET_S = 300;
/** A signed time is this close to the room's clock, and later than the one before. */
export const FRESH_MS = 60_000;
/** Sealed pushes the room keeps for one phone, and for how long. */
export const INBOX_MAX = 50;
export const INBOX_MS = 7 * 24 * 3600_000;
/** A Mac's or a phone's id: 22 characters of base64url. */
export const MOBILE_ID = /^[A-Za-z0-9_-]{22}$/;
/** What the room says to a phone itself, as opposed to what the Mac sent it. */
export const ROOM_KEY = "room";

const encoder = new TextEncoder();
export const utf8 = (text: string): Uint8Array<ArrayBuffer> => encoder.encode(text) as Uint8Array<ArrayBuffer>;

export function b64u(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Throws on text that is not base64url. */
export function unb64u(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error("not base64url");
  const plain = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4));
  const out = new Uint8Array(plain.length);
  for (let i = 0; i < plain.length; i++) out[i] = plain.charCodeAt(i);
  return out;
}

export const sha256 = async (bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
export const hex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
export const randomB64u = (bytes: number): string => b64u(crypto.getRandomValues(new Uint8Array(bytes)));

/** A Mac's id from its host key, and a phone's from its device key: both public keys in base64url. */
export const idOf = async (pub: string): Promise<string> => b64u(await sha256(unb64u(pub))).slice(0, 22);
/** What the Mac gives its room in place of a pairing code. */
export const codeHash = async (code: string): Promise<string> => hex(await sha256(utf8(code)));

/** The number both ends show while pairing, 10 to 99. */
export async function pairNumber(hostPub: string, devicePub: string, code: string): Promise<number> {
  const h = await sha256(utf8(`opal pair|${hostPub}|${devicePub}|${code}`));
  return 10 + (new DataView(h.buffer).getUint32(0) % 90);
}

export const hostText = (mac: string, at: number): string => `opal host|${mac}|${at}`;
export const ticketText = (mac: string, device: string, at: number): string => `opal ticket|${mac}|${device}|${at}`;
export const hiText = (mac: string, device: string, e: string, nonce: string): string => `opal hi|${mac}|${device}|${e}|${nonce}`;
export const heyText = (mac: string, device: string, phoneE: string, macE: string, nonce: string): string => `opal hey|${mac}|${device}|${phoneE}|${macE}|${nonce}`;

/** What the QR code holds: the room, the host key to pin, and the one-use code. */
export const pairLink = (room: string, hostKey: string, code: string): string => `opal://pair?u=${encodeURIComponent(room)}&k=${hostKey}&c=${code}`;
export function readPairLink(text: string): { room: string; hostKey: string; code: string } | null {
  try {
    const url = new URL(text);
    if (url.protocol !== "opal:" || url.host !== "pair") return null;
    const room = url.searchParams.get("u") ?? "", hostKey = url.searchParams.get("k") ?? "", code = url.searchParams.get("c") ?? "";
    // https, or this machine itself while a room is tried out here.
    if (!/^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)[:/])/.test(room) || !hostKey || !code) return null;
    return { room, hostKey, code };
  } catch { return null; }
}

export type IceServer = { urls: string | string[]; username?: string; credential?: string };

/** The Mac to its room. `s` is one phone's session; `m` is what passes between them, never read by the room. */
export type HostUp =
  | { t: "pair"; hash: string; until: number }
  | { t: "admit"; pair: string; device: string }
  | { t: "refuse"; pair: string }
  | { t: "forget"; device: string }
  | { t: "to"; s: string; m: string }
  | { t: "leave"; s: string }
  | { t: "push"; device: string; blob: string }
  | { t: "ice" };

/** The room to the Mac. */
export type HostDown =
  | { t: "hello"; devices: string[] }
  | { t: "asked"; pair: string; pub: string; name: string }
  | { t: "join"; s: string; device: string }
  | { t: "from"; s: string; m: string }
  | { t: "leave"; s: string }
  | { t: "ice"; servers: IceServer[] };

/** The handshake, in the clear but signed: the phone's `hi`, the Mac's `hey`, or `no`. */
export type PhoneHi = { t: "hi"; device: string; e: string; nonce: string; sig: string };
export type MacHey = { t: "hey"; e: string; sig: string } | { t: "no" };

/** Inside the sealed channel. */
export type PhoneSays =
  | { t: "ask"; id: string; method: string; path: string; body?: string }
  | { t: "rtc"; [k: string]: unknown };
export type MacSays =
  | { t: "keys"; push: string }
  | { t: "res"; id: string; status: number; body: string; type?: string }
  | { t: "rtc"; [k: string]: unknown };

export const PUSH_KINDS = ["reply", "asks", "done", "failed"] as const;
export type Push = { kind: (typeof PUSH_KINDS)[number]; title: string; open?: string; at: number };
