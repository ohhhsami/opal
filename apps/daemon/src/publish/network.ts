// This copy of Egg's link to the network (plan/34-publishing.md): where it is, who is signed in, and calls made as them.
// The session lives in the keys file, never in a page.
import { verifyCandidate } from "./verify.ts";
import { randomBytes } from "node:crypto";
import type { Account } from "@egg/schema";
import { PORT, SHARED_NETWORK, saveKeys, type Keys } from "../config.ts";
import type { Services } from "../services.ts";
import { snap } from "./thumb.ts";

export class NetworkError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

/** The network is a worker: the one this copy names, else the shared one, else (where there is none) the owner's own cloud. */
export const networkOf = (keys: Pick<Keys, "networkUrl" | "cloudUrl">, shared: string = SHARED_NETWORK): string | null =>
  (keys.networkUrl || shared || keys.cloudUrl)?.replace(/\/$/, "") || null;

/** A new account may adopt the unlinked apps on this Mac. A returning one gets its own copy back. */
export function switchCopy(keys: Keys, next?: string): Keys {
  const current = keys.networkAccount?.id;
  if (current === next || (keys.cloudUrl && keys.cloudToken)) return {};
  const saved = { ...keys.savedCopies };
  const back = saved[next ?? "guest"];
  if (!current && !back) return {};
  if (keys.copyKey) saved[current ?? "guest"] = { copyKey: keys.copyKey, copyBegun: keys.copyBegun };
  delete saved[next ?? "guest"];
  return { savedCopies: saved, copyKey: back?.copyKey, copyBegun: back?.copyBegun };
}

export class Network {
  private readonly s: Pick<Services, "keys"> & Partial<Pick<Services, "accountChanged">>;
  private readonly fetcher: typeof fetch;
  /** A link the owner is in the middle of: the code in the address they opened, and the secret only Egg holds. */
  private pending: { code: string; secret: string; at: number } | null = null;
  /** Takes a picture of an address. None where the network is a stand-in, so a test opens no browser. */
  verify = verifyCandidate;
  readonly snap: ((url: string) => Promise<Buffer>) | null;

  constructor(s: Pick<Services, "keys"> & Partial<Pick<Services, "accountChanged">>, fetcher?: typeof fetch, take?: (url: string) => Promise<Buffer>) {
    this.s = s;
    this.fetcher = fetcher ?? fetch;
    this.snap = take ?? (fetcher ? null : snap);
  }

  get url(): string | null { return networkOf(this.s.keys); }
  get account(): Account | null { return this.s.keys.networkToken && this.s.keys.networkAccount ? this.s.keys.networkAccount : null; }
  state(): { network: string | null; account: Account | null } { return { network: this.url, account: this.account }; }

  async call<T>(method: string, path: string, body?: unknown, signed = true): Promise<T> {
    if (!this.url) throw new NetworkError(409, "Set the cloud up first");
    if (signed && !this.account) throw new NetworkError(401, "Sign in first");
    const token = this.s.keys.networkToken;
    const res = await this.fetcher(`${this.url}${path}`, {
      method, headers: { ...(signed ? { authorization: `Bearer ${this.s.keys.networkToken}` } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000),
    });
    const json = (await res.json().catch(() => ({}))) as T & { error?: string };
    // The network no longer takes this session (it ran out, or was ended everywhere): signed out here too.
    if (res.status === 401 && signed && token === this.s.keys.networkToken) this.forget();
    if (!res.ok) throw new NetworkError(res.status, json.error ?? `The network answered ${res.status}`);
    return json;
  }

  /** One file of a published thing, sent as it is. */
  async put(site: string, path: string, bytes: Buffer, revision: string): Promise<void> {
    const res = await this.fetcher(`${this.url}/sites/${site}/files/${path.split("/").map(encodeURIComponent).join("/")}?candidate=${encodeURIComponent(revision)}`, {
      method: "PUT", headers: { authorization: `Bearer ${this.s.keys.networkToken}`, "content-length": String(bytes.length) }, body: new Uint8Array(bytes), signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) throw new NetworkError(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `${path} did not go up`);
  }

  /** The picture of a published thing, as a JPEG. */
  async putThumb(site: string, bytes: Buffer): Promise<void> {
    const res = await this.fetcher(`${this.url}/sites/${site}/thumb`, {
      method: "PUT", headers: { authorization: `Bearer ${this.s.keys.networkToken}`, "content-type": "image/jpeg", "content-length": String(bytes.length) }, body: new Uint8Array(bytes), signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new NetworkError(res.status, "The picture did not go up");
  }

  /** Starts a sign-in. The owner opens the address; the network sends their browser back here with a grant. */
  async startLink(): Promise<{ url: string }> {
    if (!this.url) throw new NetworkError(409, "Set the cloud up first");
    const secret = randomBytes(32).toString("hex");
    const { code } = await this.call<{ code: string }>("POST", "/account/link", { secret, port: PORT }, false);
    this.pending = { code, secret, at: Date.now() };
    return { url: `${this.url}/account/link?code=${code}` };
  }

  /** The browser came back. Only the link this copy started, within ten minutes, is taken. */
  async finishLink(code: string, grant: string): Promise<Account> {
    const pending = this.pending;
    this.pending = null;
    if (!pending || pending.code !== code || Date.now() - pending.at > 10 * 60 * 1000) throw new NetworkError(410, "That link ran out. Start again in Opal");
    const session = await this.call<{ token: string; account: Account }>("POST", "/account/link/take", { code, secret: pending.secret, grant }, false);
    const patch = { ...switchCopy(this.s.keys, session.account.id), networkToken: session.token, networkAccount: session.account };
    saveKeys(patch);
    this.s.keys = { ...this.s.keys, ...patch };
    return session.account;
  }

  /** A session lasts thirty days. One older than a week is swapped for a fresh one, so a copy in use stays signed in. */
  async renew(): Promise<void> {
    const token = this.s.keys.networkToken;
    if (!token || !this.account) return;
    let issued = 0;
    try { issued = (JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()) as { i?: number }).i ?? 0; } catch { return; }
    if (Date.now() - issued < 7 * 24 * 60 * 60 * 1000) return;
    const fresh = await this.call<{ token: string }>("POST", "/account/renew", {}).catch(() => null);
    if (!fresh?.token || token !== this.s.keys.networkToken) return;
    saveKeys({ networkToken: fresh.token });
    this.s.keys = { ...this.s.keys, networkToken: fresh.token };
  }

  forget(): void {
    this.pending = null;
    const patch = { ...switchCopy(this.s.keys), networkToken: "", networkAccount: undefined };
    saveKeys(patch);
    this.s.keys = { ...this.s.keys, ...patch };
    this.s.accountChanged?.();
  }
}
