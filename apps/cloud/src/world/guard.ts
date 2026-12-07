// Keeping one sender from crowding a room: how many guests one address brings, how fast anyone sends, and which
// names belong to accounts. Pure apart from the hash, so it is tested as it is.
import type { Account } from "@egg/schema";
import { sha256 } from "../network/token.ts";

/** The header the worker alone sets: a short hash of where a connection comes from. The address itself is not kept. */
export const FROM_HEADER = "x-egg-from";
const ACCOUNT_HEADER = "x-egg-account";

export const GUARD = {
  /** Guests from one address in one room. A household or an office fits; a script does not. */
  guestsPerAddress: 8,
  /** Guests fill at most this share of a room, so people who signed in still get in. */
  guestShare: 0.8,
  /** Drops in ten seconds after which a socket is closed. */
  closeAfter: 400,
} as const;

/** Per second, and how many at once. */
export type Rate = readonly [perSecond: number, burst: number];
export type Rates = { all: Rate } & Record<string, Rate>;

/** A world: positions come five times a second, a title rarely, an introduction in a burst of candidates. */
export const WORLD_RATES: Rates = { all: [25, 80], here: [12, 24], "share:title": [1, 3], name: [0.5, 2], opened: [2, 10] };
/** A published thing's room: every keystroke and caret is a message. */
export const ROOM_RATES: Rates = { all: [60, 300] };

type Bucket = { tokens: number; at: number };

/** How fast one socket sends. `drop`: this one is not passed on. `close`: it kept sending far past its share. */
export class Gate {
  readonly #rates: Rates;
  readonly #buckets = new Map<string, Bucket>();
  #dropped = 0;
  #since: number;
  constructor(rates: Rates, now: number) { this.#rates = rates; this.#since = now; }

  pass(kind: string, now: number): "ok" | "drop" | "close" {
    const own = this.#rates[kind];
    if (this.#take("all", this.#rates.all, now) && (!own || kind === "all" || this.#take(kind, own, now))) return "ok";
    if (now - this.#since >= 10_000) { this.#since = now; this.#dropped = 0; }
    this.#dropped += 1;
    return this.#dropped > GUARD.closeAfter ? "close" : "drop";
  }

  #take(key: string, [perSecond, burst]: Rate, now: number): boolean {
    const b = this.#buckets.get(key) ?? { tokens: burst, at: now };
    b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * perSecond);
    b.at = now;
    this.#buckets.set(key, b);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }
}

/** One gate for each person in a room. */
export class Gates {
  readonly #rates: Rates;
  readonly #gates = new Map<string, Gate>();
  constructor(rates: Rates) { this.#rates = rates; }
  pass(id: string, kind: string, now: number): "ok" | "drop" | "close" {
    let gate = this.#gates.get(id);
    if (!gate) this.#gates.set(id, (gate = new Gate(this.#rates, now)));
    return gate.pass(kind, now);
  }
  forget(id: string): void { this.#gates.delete(id); }
}

/** Whether one more guest from this address may come in, given who is in already. */
export function guestMayEnter(inside: Iterable<{ guest: boolean; from?: string }>, from: string, most: number): boolean {
  let guests = 0;
  let same = 0;
  for (const one of inside) {
    if (!one.guest) continue;
    guests += 1;
    if (one.from === from) same += 1;
  }
  return same < GUARD.guestsPerAddress && guests < Math.floor(most * GUARD.guestShare);
}

/** A name as an account name is written: lower case letters and digits, nothing else. "Théo!" and "t-h-e-o" are both "theo". */
export const bareName = (name: string): string => name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Whether a guest's name is an account's. Unsure: it is. */
export async function nameTaken(env: Env, name: string): Promise<boolean> {
  try { return await env.ACCOUNTS.getByName("all").nameTaken(bareName(name)); } catch { return true; }
}

/** What an object is told of who asks and from where. Whatever the asker said of either is dropped first. */
export async function passOn(request: Request, account: Account | null, secret: string): Promise<Request> {
  const headers = new Headers(request.headers);
  headers.delete(ACCOUNT_HEADER);
  headers.delete(FROM_HEADER);
  if (account) headers.set(ACCOUNT_HEADER, encodeURIComponent(JSON.stringify(account)));
  headers.set(FROM_HEADER, (await sha256(`${secret}:${request.headers.get("CF-Connecting-IP") ?? "local"}`)).slice(0, 16));
  return new Request(request, { headers });
}

export const fromOf = (request: Request): string => request.headers.get(FROM_HEADER) ?? "local";
