// One object for the whole egg: the vault, and the sockets that get a nudge when any inbox grows.
import { DurableObject } from "cloudflare:workers";
import { fail } from "./http.ts";
import type { VaultValue } from "./net/policy.ts";
import type { Sql } from "./store/sql.ts";
import type { ModelCredential } from "@egg/schema";
import { dropModelKey, migrateModelKeys, modelProviders, putModelKey, sealedModelKey } from "./store/model-keys.ts";
import { deleteEntry, listEntries, migrateVault, putEntry, sealedFor, type VaultEntry } from "./store/vault.ts";
import { open, seal } from "./vault-crypto.ts";

export type Nudge = { type: "inbox"; hatchling: string; seq: number } | { type: "approval"; hatchling: string; id: string };

export class Hub extends DurableObject<Env> {
  #sql: Sql;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#sql = { exec: (query, ...params) => ctx.storage.sql.exec(query, ...(params as SqlStorageValue[])).toArray() as never[] };
    migrateVault(this.#sql);
    migrateModelKeys(this.#sql);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /** The nudge socket. It hibernates, so an idle connection costs nothing. */
  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return fail(426, "websocket only");
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Only a nudge. A missed one loses nothing: the pull is the source of truth. */
  nudge(message: Nudge): void {
    const text = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(text);
      } catch {
        // A dead socket is dropped by the runtime.
      }
    }
  }

  override webSocketClose(socket: WebSocket, code: number): void {
    socket.close(code === 1005 || code === 1006 ? 1000 : code);
  }

  /** The keys in the app's settings. A null removes that provider's key. */
  async putModelKeys(keys: Partial<Record<ModelCredential, string | null>>): Promise<string[]> {
    for (const [provider, value] of Object.entries(keys) as [ModelCredential, string | null][]) {
      if (value) putModelKey(this.#sql, provider, await seal(this.env.EGG_VAULT_KEY, `model:${provider}`, value), new Date());
      else dropModelKey(this.#sql, provider);
    }
    return modelProviders(this.#sql);
  }

  modelProviders(): string[] {
    return modelProviders(this.#sql);
  }

  /** Called by the worker's model proxy only. The value never enters a machine. */
  async modelKey(provider: string): Promise<string | null> {
    const sealed = sealedModelKey(this.#sql, provider);
    return sealed ? open(this.env.EGG_VAULT_KEY, `model:${provider}`, sealed) : null;
  }

  async putSecret(name: string, value: string, hosts: string[]): Promise<void> {
    putEntry(this.#sql, name, hosts, await seal(this.env.EGG_VAULT_KEY, name, value), new Date());
  }

  listSecrets(): VaultEntry[] {
    return listEntries(this.#sql);
  }

  deleteSecret(name: string): boolean {
    return deleteEntry(this.#sql, name);
  }

  /** Called by the worker's outbound handler only. The values never enter a machine. */
  async secretsFor(host: string, names: string[]): Promise<VaultValue[]> {
    const out: VaultValue[] = [];
    for (const entry of sealedFor(this.#sql, host, names)) {
      const value = await open(this.env.EGG_VAULT_KEY, entry.name, entry.sealed);
      if (value !== null) out.push({ name: entry.name, value, hosts: entry.hosts });
    }
    return out;
  }
}
