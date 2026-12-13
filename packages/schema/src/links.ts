// A private link: Opal's UI or a helper's screen, on the owner's own worker, for five minutes. plan/52-private-links.md.
// This file is the contract between the worker, which hosts the link, and the Mac, which answers through a tunnel.

/** How long a link lives. Both sides hold to it on their own. */
export const LINK_MS = 5 * 60_000;
/** The browser that opened the link holds this, and nothing else does. */
export const LINK_COOKIE = "__Host-opal-link";
/** Set by the worker alone on what it hands to the hub: which door a request came through. */
export const LINK_VIA = "x-opal-via";

/** `screen` is a helper's cloud computer, hosted by the worker. `opal` is Opal on the Mac, passed through. */
export type LinkKind = "screen" | "opal";
/** What the page behind a link asks: what it is and when it ends. */
export type LinkState = { kind: LinkKind; name: string; until: string };

/** Never passed through a link or a phone, either way: keys, the wallet, saved logins, setup, the owner's terminals, and adding phones. */
export const LINK_CLOSED = /^\/api\/(wallet|logins|keys|settings|heartbeat\/apps|personal\/priorities|setup|onboarding|account|cloud\/setup|cloud\/[\w-]+\/shell|terminal|chatgpt|claude|phones)(\/|$)/;
/** The one socket a link carries: a helper's screen. */
export const LINK_SOCKET = /^\/api\/cloud\/[\w-]+\/screen\/?$/;

/**
 * Whether a link carries a request for that path (its query may follow). Only what is plainly a path of Opal's own:
 * it is read as Opal would at its most generous, so no other spelling of a closed path gets through.
 */
export function linkCarries(path: string): boolean {
  if (!/^\/(?!\/)/.test(path) || path.includes("\\")) return false;
  try {
    const plain = decodeURIComponent(new URL(path, "http://x").pathname).replace(/\/{2,}/g, "/").toLowerCase();
    return !LINK_CLOSED.test(plain);
  } catch { return false; }
}
/** Whether a link carries that socket. */
export function linkJoins(path: string): boolean {
  if (!linkCarries(path)) return false;
  try { return LINK_SOCKET.test(new URL(path, "http://x").pathname); } catch { return false; }
}

export type Header = [name: string, value: string];
/** Worker to Mac. A request's body follows as chunks, then `end`. */
export type TunnelDown =
  | { t: "req"; n: number; method: string; path: string; headers: Header[] }
  | { t: "end"; n: number }
  | { t: "abort"; n: number }
  | { t: "ws"; n: number; path: string; protocols: string[] }
  | { t: "ws-close"; n: number }
  | { t: "over" };
/** Mac to worker. A response's body follows as chunks, then `end`. */
export type TunnelUp =
  | { t: "res"; n: number; status: number; headers: Header[] }
  | { t: "end"; n: number }
  | { t: "fail"; n: number }
  | { t: "ws-close"; n: number };

/** What a binary frame holds. */
export const FRAME = { body: 0, binary: 1, text: 2 } as const;
export type FrameKind = (typeof FRAME)[keyof typeof FRAME];
/** A body goes in pieces no larger than this. */
export const TUNNEL_CHUNK = 256 * 1024;
/** The largest body a link takes in. */
export const TUNNEL_BODY = 16 * 1024 * 1024;

/** A binary frame: which request, what it holds, then the bytes. */
export function frame(n: number, kind: FrameKind, payload: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(5 + payload.length);
  new DataView(out.buffer).setUint32(0, n);
  out[4] = kind;
  out.set(payload, 5);
  return out;
}

export function unframe(data: ArrayBuffer | Uint8Array): { n: number; kind: number; payload: Uint8Array } | null {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.length < 5) return null;
  return { n: new DataView(bytes.buffer, bytes.byteOffset, 5).getUint32(0), kind: bytes[4]!, payload: bytes.subarray(5) };
}

/** Headers that belong to one hop, or to the browser's own session with the worker. They never cross the tunnel. */
const HOP = new Set(["connection", "keep-alive", "transfer-encoding", "upgrade", "te", "trailer", "proxy-authorization", "proxy-authenticate", "host", "origin", "referer", "cookie", "set-cookie", "content-length", "content-encoding", "accept-encoding", "authorization", LINK_VIA]);

export function carried(headers: Iterable<[string, string]>): Header[] {
  const out: Header[] = [];
  for (const [name, value] of headers) {
    const lower = name.toLowerCase();
    if (HOP.has(lower) || lower.startsWith("cf-") || lower.startsWith("x-forwarded-") || lower.startsWith("sec-")) continue;
    out.push([lower, value]);
  }
  return out;
}
