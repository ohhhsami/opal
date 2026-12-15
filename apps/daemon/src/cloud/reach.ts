// Where chat apps, apps and helpers' computers live (plan/50-shared-reach.md): the owner's own cloud when there is
// one, else the shared worker, where this copy has a store of its own behind a key made here. Nothing is asked of the
// shared worker until the owner has kept something there. Its computers also need the owner signed in to Opal (an
// account, plan/34-publishing.md). Signed-in copies use the same account for all cloud features.
import { randomBytes } from "node:crypto";
import { copyId, SESSION_HEADER } from "@egg/schema";
import { type Keys, saveKeys } from "../config.ts";
import { networkOf } from "../publish/network.ts";
import type { Services } from "../services.ts";

export class Reach {
  private s: Services;
  private fetcher: typeof fetch;
  /** Keeps the key. A stand-in worker keeps nothing on disk, so a test never writes the keys file. */
  private save: (keys: Keys) => void;
  constructor(services: Services, fetcher?: typeof fetch) { this.s = services; this.fetcher = fetcher ?? fetch; this.save = fetcher ? () => undefined : saveKeys; }

  /** On the owner's own cloud. Used for deployment and storage labels. */
  get own(): boolean { return this.s.cloud.own; }
  private get shared(): string | null { return networkOf({ networkUrl: this.s.keys.networkUrl }); }
  /** There is somewhere to keep a chat app or an app. */
  get connected(): boolean { return this.own || !!this.shared; }
  /** Something is kept there, or may be: the owner's cloud always, the shared worker once this copy wrote to it. */
  get begun(): boolean { return this.own || (!!this.shared && !!this.s.keys.copyKey && !!this.s.keys.copyBegun); }
  /** Changes when the place does, so a slow answer from the old place is dropped. */
  get mark(): string { const k = this.s.keys; return this.own ? `${k.cloudUrl}\n${k.cloudToken}` : `${this.shared}\n${k.copyKey ?? ""}\n${k.networkAccount?.id ?? ""}`; }

  /** A shared account stays the same when its first call creates the local copy key. */
  get setupMark(): string {
    if (this.own || (!this.computers && this.begun)) return this.mark;
    return JSON.stringify([this.shared, this.s.keys.networkAccount?.id]);
  }

  private keep(keys: Keys): void { this.s.keys = { ...this.s.keys, ...keys }; this.save(keys); }
  /** Helpers' computers on the shared worker: there is one, and the owner is signed in to Opal there. */
  get computers(): boolean { return !this.own && !!this.shared && !!this.s.keys.networkToken && !!this.s.keys.networkAccount; }
  /** Where a helper's computer is asked, and as whom: this copy's key and the owner's session. */
  computer(): { url: string; headers: Record<string, string> } {
    return { url: this.shared!, headers: { authorization: `Bearer ${this.key()}`, [SESSION_HEADER]: this.s.keys.networkToken! } };
  }
  /** Something is kept on the shared worker now, so the nudge socket opens. */
  kept(): void {
    if (this.s.keys.copyBegun) return;
    this.keep({ copyBegun: true });
    this.s.phone?.resume();
  }

  private key(): string {
    if (!this.s.keys.copyKey) this.keep({ copyKey: `egc_${randomBytes(32).toString("hex")}` });
    return this.s.keys.copyKey!;
  }

  /** The address platforms call, which also names this copy's people and mail on this Mac. */
  async origin(): Promise<string> {
    return this.own ? this.s.keys.cloudUrl!.replace(/\/$/, "") : `${this.shared}/c/${await copyId(this.key())}`;
  }

  /** Where the nudge socket opens, and what it says to be let in. */
  socket(): { url: string; token: string } {
    const at = this.own ? this.s.keys.cloudUrl!.replace(/\/$/, "") : this.shared!;
    return { url: `${at.replace(/^http/, "ws")}/nudge`, token: this.own ? this.s.keys.cloudToken! : this.key() };
  }

  async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    if (this.own || this.computers) return this.s.cloud.call<T>(method, path, body);
    if (!this.shared) throw new Error("No cloud account is connected");
    const res = await this.fetcher(`${this.shared}${path}`, {
      method, headers: { authorization: `Bearer ${this.key()}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Cloud ${res.status}: ${(await res.text()).slice(0, 200)}`);
    if (method !== "GET") this.kept();
    return (await res.json()) as T;
  }

  /**
   * A cloud of the owner's own has come. What this copy kept on the shared worker goes: its chat apps are taken off
   * their platforms and its key and sign-ins are wiped. The owner pairs again on their own cloud. Nothing to do
   * when nothing was kept. A failure keeps the key, so the next start tries again.
   */
  async leave(): Promise<void> {
    const key = this.s.keys.copyKey, shared = this.shared;
    if (!this.own || !key) return;
    if (shared && this.s.keys.copyBegun) {
      const res = await this.fetcher(`${shared}/copy`, { method: "DELETE", headers: { authorization: `Bearer ${key}`, ...(this.s.keys.networkToken ? { [SESSION_HEADER]: this.s.keys.networkToken } : {}) }, signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`Cloud ${res.status}`);
    }
    this.keep({ copyKey: undefined, copyBegun: undefined });
  }
}
