// One object for the whole egg: the vault, and the sockets that get a nudge when any inbox grows.
import { DurableObject } from "cloudflare:workers";
import { fail } from "./http.ts";
import type { VaultValue } from "./net/policy.ts";
import type { Sql } from "./store/sql.ts";
import type { Approval, ChannelName, ChannelState, ChannelTaken, Contact, ContactPut, MessageAsk, MessageAsked, MessageDecision, ModelCredential, Nudge, People, SourceApp, SourceAppDetail, SourceName, SourceState, SourceWant } from "@egg/schema";
import { Phone, type Decision } from "./channels/phone.ts";
import type { Result } from "./channels/people.ts";
import { adapters } from "./channels/all.ts";
import type { Answer, Creds, Hooked, Incoming } from "./channels/adapter.ts";
import { migrateChannels } from "./store/channels.ts";
import { sources } from "./sources/all.ts";
import { AppEvents } from "./sources/app-events.ts";
import { migrateSources } from "./store/sources.ts";
import { dropModelKey, migrateModelKeys, modelProviders, putModelKey, sealedModelKey } from "./store/model-keys.ts";
import { deleteEntry, listEntries, migrateVault, putEntry, sealedFor, type VaultEntry } from "./store/vault.ts";
import { open, seal } from "./vault-crypto.ts";

export type { Nudge };

export class Hub extends DurableObject<Env> {
  #sql: Sql;
  #phone: Phone;
  #apps: AppEvents;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#sql = { exec: (query, ...params) => ctx.storage.sql.exec(query, ...(params as SqlStorageValue[])).toArray() as never[] };
    migrateVault(this.#sql);
    migrateModelKeys(this.#sql);
    migrateChannels(this.#sql);
    const all = adapters(env);
    this.#phone = new Phone({
      sql: this.#sql,
      seal: (name, value) => seal(env.EGG_VAULT_KEY, name, value),
      open: (name, sealed) => open(env.EGG_VAULT_KEY, name, sealed),
      adapter: (channel) => all[channel],
      background: (work) => ctx.waitUntil(work),
      listeners: () => ctx.getWebSockets().length,
      nudge: (message) => this.nudge(message),
      wakeAt: (ms) => ctx.storage.setAlarm(ms),
      chat: (hatchling, channel, text) => env.HATCHLING.getByName(hatchling).chat(channel, text),
      decide: (hatchling, approval, decision) => env.HATCHLING.getByName(hatchling).decideApproval(approval, decision),
      now: () => new Date(),
    });
    migrateSources(this.#sql);
    const from = sources();
    this.#apps = new AppEvents({
      sql: this.#sql,
      seal: (name, value) => seal(env.EGG_VAULT_KEY, name, value),
      open: (name, sealed) => open(env.EGG_VAULT_KEY, name, sealed),
      source: (name) => from[name],
      fire: (hatchling, trigger, event) => env.HATCHLING.getByName(hatchling).appEvent(trigger, event),
      background: (work) => ctx.waitUntil(work),
      now: () => new Date(),
    });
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

  // Chat channels. What the owner typed is sealed like a model key and is only ever opened to call the platform.

  channel(channel: ChannelName): ChannelState { return this.#phone.state(channel); }
  channelConnect(channel: ChannelName, fields: Creds, origin: string): Promise<ChannelState> { return this.#phone.connect(channel, fields, origin); }
  channelPair(channel: ChannelName): ChannelState | null { return this.#phone.pair(channel); }
  channelRemove(channel: ChannelName): Promise<boolean> { return this.#phone.remove(channel); }
  channelHook(channel: ChannelName, hooked: Hooked): Promise<Answer | null> { return this.#phone.hook(channel, hooked); }
  /** Something that reached the worker another way than the channel's address: a mail. */
  channelEvent(channel: ChannelName, event: Incoming): Promise<void> { return this.#phone.event(channel, event); }
  channelTake(id: string): ChannelTaken { return this.#phone.take(id); }
  channelSay(channel: ChannelName, text: string): Promise<boolean> { return this.#phone.say(channel, text); }
  channelApproval(channel: ChannelName, hatchling: string, name: string, card: Approval): Promise<void> { return this.#phone.approval(channel, hatchling, name, card); }
  // People a hatchling may message besides the owner: plan/30-reaching-others.md.

  people(): Promise<People> { return this.#phone.people.state(); }
  peopleSet(owner: string): Promise<People> { this.#phone.people.setOwner(owner); return this.#phone.people.state(); }
  contactAdd(input: ContactPut): Promise<Result<Contact>> { return this.#phone.people.add(input); }
  contactPut(id: string, input: ContactPut): Promise<Result<Contact>> { return this.#phone.people.update(id, input); }
  contactRemove(id: string): boolean { return this.#phone.people.remove(id); }
  contactInvite(id: string): Promise<Result<Contact>> { return this.#phone.people.invite(id); }
  /** A hatchling asks to message someone. */
  message(ask: MessageAsk): Promise<MessageAsked> { return this.#phone.people.ask(ask); }
  messageDecide(id: string, decision: MessageDecision, text?: string): Promise<MessageAsked> { return this.#phone.people.decide(id, decision, text); }

  // Events in apps that start routines: plan/41-app-events.md. The key is sealed like a model key, and no hatchling can list or use it.

  source(source: SourceName): SourceState { return this.#apps.state(source); }
  sourceConnect(source: SourceName, fields: Record<string, string>, origin: string): Promise<SourceState> { return this.#apps.connect(source, fields, origin); }
  sourceRemove(source: SourceName): Promise<boolean> { return this.#apps.remove(source); }
  sourceApps(source: SourceName, search: string): Promise<SourceApp[]> { return this.#apps.apps(source, search); }
  sourceApp(source: SourceName, app: string): Promise<SourceAppDetail> { return this.#apps.app(source, app); }
  sourceLink(source: SourceName, app: string, back: string): Promise<string> { return this.#apps.link(source, app, back); }
  sourceBack(source: SourceName, app: string): Promise<boolean> { return this.#apps.back(source, app); }
  sourceHook(source: SourceName, hooked: Hooked): Promise<Answer | null> { return this.#apps.hook(source, hooked); }
  /** A hatchling's object says what its file waits for now. An empty list when it is removed. */
  sourceSync(hatchling: string, wants: SourceWant[]): Promise<void> { return this.#apps.sync(hatchling, wants); }

  /** Is a local half likely there to apply a proposal now? Only likely: a sleeping Mac's socket lingers. */
  listening(): boolean { return this.ctx.getWebSockets().length > 0; }

  /** A message the local half did not take in time goes to the cloud half. */
  override async alarm(): Promise<void> {
    await this.#phone.due();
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
