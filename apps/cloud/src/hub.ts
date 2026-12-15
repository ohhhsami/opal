// One object for the whole egg: the vault, and the sockets that get a nudge when any inbox grows.
import { DurableObject } from "cloudflare:workers";
import { fail } from "./http.ts";
import { sharedDomain } from "./shared-domain.ts";
import { admitCopy, isCopyHub } from "./copy.ts";
import { helperObject } from "./whose.ts";
import type { VaultValue } from "./net/policy.ts";
import type { Sql } from "./store/sql.ts";
import { CALL_MODEL, LINK_VIA, MAC_HEADER, MAC_HERE, MAC_ID, PHONE_HATCHLING, SOURCES, type Approval, type CallRecord, type CallRing, type CallRung, type ChannelAnswer, type ChannelAsk, type ChannelName, type ChannelState, type ChannelsState, type ChannelTaken, type Contact, type ContactPut, type MessageAsk, type MessageAsked, type MessageDecision, type ModelCredential, type Nudge, type People, type Payment, type PaymentAsk, type PaymentState, type SourceAction, type SourceApp, type SourceAppDetail, type SourceName, type SourceRan, type SourceState, type SourceWant, type WalletCard, type WalletEdit, type WalletPut, type WalletState, type LoginPut, type LoginSession, type ConnectionAdd, type ConnectionAdded, type ConnectionsState, type LoginShown, type LoginsState, type LinkKind } from "@egg/schema";
import { Calls, workerSocket } from "./channels/call-live.ts";
import { Phone, type Decision } from "./channels/phone.ts";
import { chooseMac, chosenMac, mayTake, pickMac, type MacSocket } from "./channels/macs.ts";
import type { Result } from "./channels/people.ts";
import { adapters } from "./channels/all.ts";
import type { Answer, Creds, Hooked, Incoming, Sound } from "./channels/adapter.ts";
import { workersSpeech, type Runner } from "./channels/speech.ts";
import { migrateChannels } from "./store/channels.ts";
import { migrateLinks } from "./store/links.ts";
import { Links } from "./links/links.ts";
import type { Wire } from "./links/relay.ts";
import { getAgentByName } from "agents";
import { getMeta, setMeta } from "./store/contacts.ts";
import { sources } from "./sources/all.ts";
import { AppActions } from "./sources/app-actions.ts";
import { AppEvents } from "./sources/app-events.ts";
import { Wallet } from "./wallet/wallet.ts";
import { Logins } from "./logins/logins.ts";
import { Connections } from "./connections/connections.ts";
import { CATALOG } from "../catalog/index.ts";
import { migrateSources } from "./store/sources.ts";
import { dropModelKey, migrateModelKeys, modelProviders, putModelKey, sealedModelKey } from "./store/model-keys.ts";
import { deleteEntry, listEntries, migrateVault, putEntry, sealedFor, type VaultEntry } from "./store/vault.ts";
import { open, seal } from "./vault-crypto.ts";

export type { Nudge };

const ORIGIN = "origin";

export class Hub extends DurableObject<Env> {
  #sql: Sql;
  #phone: Phone;
  /** Phone calls that are live, each with its socket: plan/40-calls.md. */
  #calls: Calls;
  #apps: AppEvents;
  #actions: AppActions;
  #wallet: Wallet;
  #logins: Logins;
  /** Apps from Opal's own catalog: plan/58-connections.md. */
  #connections: Connections;
  /** Private links to Opal and to a helper's screen: plan/52-private-links.md. */
  #links: Links;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#sql = { exec: (query, ...params) => ctx.storage.sql.exec(query, ...(params as SqlStorageValue[])).toArray() as never[] };
    this.#migrate();
    const enabled = (): boolean => !this.#copy() || !!getMeta(this.#sql, "copy.account");
    // A helper of this hub's own: the owner's by its id, a copy's by the copy and its id (whose.ts).
    const helper = (hatchling: string) => {
      const mine = this.#copyId();
      return mine === undefined ? null : env.HATCHLING.getByName(helperObject(mine, hatchling));
    };
    const key = (): Promise<string | null> => this.modelKey("openai");
    this.#calls = new Calls({
      sql: this.#sql, fetcher: (input, init) => fetch(input, init), key, socket: workerSocket,
      model: () => env.EGG_CALL_MODEL || CALL_MODEL,
      hatchling: async () => (await helper(PHONE_HATCHLING)?.hatchlingName()) ?? "",
      creds: () => this.#phone.creds("call"),
      said: (chat, text, id) => this.#phone.event("call", { kind: "text", id, chat, text }),
      tell: (text) => this.#phone.tell(text),
      nudge: () => this.nudge({ type: "call" }),
      wakeAt: (ms) => this.#wake(ms),
      background: (work) => ctx.waitUntil(work),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: () => new Date(),
    });
    const all = adapters(env, fetch, Date.now, { key, send: (creds, to, text) => this.#calls.send(creds, to, text) });
    this.#phone = new Phone({
      sql: this.#sql,
      seal: (name, value) => seal(env.EGG_VAULT_KEY, name, value),
      open: (name, sealed) => open(env.EGG_VAULT_KEY, name, sealed),
      adapter: (channel) => all[channel],
      background: (work) => ctx.waitUntil(work),
      listeners: () => ctx.getWebSockets().length,
      nudge: (message) => this.nudge(message),
      wakeAt: (ms) => this.#wake(ms),
      half: enabled,
      prefix: () => this.#copyId() ? `/c/${this.#copyId()}` : "",
      chat: async (hatchling, channel, text, spoken, request, conversation) =>
        (enabled() && await helper(hatchling)?.chat(channel, text, spoken, request, conversation)) || { ok: false, reason: "not-provisioned" },
      get speech() { return env.AI && enabled() ? workersSpeech(env.AI as unknown as Runner) : null; },
      decide: async (hatchling, approval, decision, remark) => (await helper(hatchling)?.decideApproval(approval, decision, remark)) ?? { ok: false, reason: "No cloud computer" },
      ring: (call) => this.#calls.incoming(call),
      links: { on: () => this.#links.on(), make: (want) => this.#links.make(want) },
      now: () => new Date(),
    });
    this.#links = new Links({
      sql: this.#sql,
      own: enabled,
      origin: () => {
        const id = this.#copyId(), domain = sharedDomain(env);
        if (id === null) return getMeta(this.#sql, ORIGIN);
        return domain && id ? `https://${id}.${domain}` : null;
      },
      listeners: () => ctx.getWebSockets().length,
      nudge: (message) => this.nudge(message),
      wakeAt: (ms) => void this.#wake(ms),
      name: async (hatchling) => (await helper(hatchling)?.hatchlingName()) ?? "Helper",
      screen: async (hatchling) => {
        const mine = this.#copyId();
        if (mine === undefined) return null;
        const agent = await getAgentByName(env.HATCHLING, helperObject(mine, hatchling));
        const answer = await agent.fetch(new Request(`https://hub/h/${hatchling}/screen?control=1`, { headers: { Upgrade: "websocket", "Sec-WebSocket-Protocol": "binary" } }));
        const socket = answer.webSocket;
        if (!socket) return null;
        socket.binaryType = "arraybuffer";
        socket.accept();
        return socket as unknown as Wire;
      },
      // Not hibernating, so that these never count as a local half listening for a nudge.
      upgrade: (protocol) => {
        const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
        server.binaryType = "arraybuffer";
        server.accept();
        return { server: server as unknown as Wire, response: new Response(null, { status: 101, webSocket: client, headers: protocol ? { "Sec-WebSocket-Protocol": protocol } : {} }) };
      },
      done: (card) => this.#phone.taken(card),
      now: () => Date.now(),
    });
    const from = sources();
    this.#apps = new AppEvents({
      sql: this.#sql,
      seal: (name, value) => seal(env.EGG_VAULT_KEY, name, value),
      open: (name, sealed) => open(env.EGG_VAULT_KEY, name, sealed),
      source: (name) => from[name],
      fire: async (hatchling, trigger, event) => helper(hatchling)?.appEvent(trigger, event),
      background: (work) => ctx.waitUntil(work),
      now: () => new Date(),
    });
    this.#connections = new Connections({
      sql: this.#sql,
      seal: (name, value) => seal(env.EGG_VAULT_KEY, name, value),
      open: (name, sealed) => open(env.EGG_VAULT_KEY, name, sealed),
      fetcher: (input, init) => fetch(input, init),
      catalog: CATALOG,
      now: () => new Date(),
    });
    this.#actions = new AppActions({ held: (name) => this.#apps.held(name), source: (name) => from[name], connections: this.#connections });
    this.#wallet = new Wallet({
      sql: this.#sql,
      seal: (name, value) => seal(env.EGG_VAULT_KEY, name, value),
      open: (name, sealed) => open(env.EGG_VAULT_KEY, name, sealed),
      now: () => new Date(),
    });
    this.#logins = new Logins({
      sql: this.#sql,
      seal: (name, value) => seal(env.EGG_VAULT_KEY, name, value),
      open: (name, sealed) => open(env.EGG_VAULT_KEY, name, sealed),
      now: () => new Date(),
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  #migrate(): void {
    migrateVault(this.#sql);
    migrateModelKeys(this.#sql);
    migrateChannels(this.#sql);
    migrateSources(this.#sql);
    migrateLinks(this.#sql);
  }

  /** The worker's public address, as a chat app reaches it: where a private link is hosted. Never a copy's. */
  #at(origin: string): void {
    if (!this.#copy() && /^https?:\/\//.test(origin) && getMeta(this.#sql, ORIGIN) !== origin) setMeta(this.#sql, ORIGIN, origin);
  }

  /**
   * Is this the hub of a copy with no cloud of its own (copy.ts)? Read from the object's name each time, and kept,
   * so that a wake with no name still knows: a copy's messages must never reach the owner's own helpers.
   */
  #copy(): boolean {
    const named = isCopyHub(this.ctx.id.name);
    if (named === null) return getMeta(this.#sql, "copy") === "1";
    if (named && getMeta(this.#sql, "copy") !== "1") setMeta(this.#sql, "copy", "1");
    if (named && getMeta(this.#sql, "copy.id") !== this.ctx.id.name!.slice(2)) setMeta(this.#sql, "copy.id", this.ctx.id.name!.slice(2));
    return named;
  }

  /** The copy this hub is, null for the owner's own. undefined when a copy's id is not known: none of its helpers is reached. */
  #copyId(): string | null | undefined {
    if (!this.#copy()) return null;
    return getMeta(this.#sql, "copy.id") ?? undefined;
  }

  /** Pin this copy to the first account that uses it. Keep the binding across object sleep. */
  admit(account: string | null): boolean {
    if (!this.#copy()) return false;
    const first = account && !getMeta(this.#sql, "copy.account");
    if (!admitCopy(this.#sql, account)) return false;
    if (first) for (const socket of this.ctx.getWebSockets()) socket.close(1000, "signed in");
    return true;
  }

  /** A copy leaves: each chat app and app is told to stop calling, then everything it kept here goes. */
  async leave(): Promise<boolean> {
    if (!this.#copy()) return false;
    for (const state of this.#phone.states().channels) if (state.bot) await this.#phone.remove(state.channel).catch(() => false);
    for (const source of SOURCES) await this.#apps.remove(source).catch(() => false);
    for (const socket of this.ctx.getWebSockets()) socket.close(1000, "left");
    const account = getMeta(this.#sql, "copy.account");
    await this.ctx.storage.deleteAll();
    this.#migrate();
    setMeta(this.#sql, "copy", "1");
    if (account) setMeta(this.#sql, "copy.account", account);
    return true;
  }

  /** The nudge socket. It hibernates, so an idle connection costs nothing. A private link's requests come here too, marked by the worker. */
  override async fetch(request: Request): Promise<Response> {
    const via = request.headers.get(LINK_VIA);
    if (via === "link") return this.#links.fetch(request);
    if (via === "tunnel") return this.#links.tunnel(request);
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return fail(426, "websocket only");
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    const named = request.headers.get(MAC_HEADER);
    const mac = named && MAC_ID.test(named) ? named : null;
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ mac, at: Date.now() } satisfies Omit<MacSocket<WebSocket>, "socket">);
    // What waits goes to this Mac only when a chat message would: no other Mac the owner chose is connected.
    // What a Mac took and has not answered goes back to that Mac.
    const chosen = chosenMac(this.#sql);
    const first = !chosen || mac === chosen || !this.#macs().some((s) => s.mac === chosen);
    for (const row of this.#sql.exec<{channel: ChannelName; id: string; state: string; claimant: string | null}>("SELECT channel,id,state,claimant FROM chat_pending p WHERE state='waiting' OR state='local' AND claimant IS NOT NULL AND NOT EXISTS(SELECT 1 FROM chat_sends s WHERE s.request=p.id AND s.operation='reply') ORDER BY rowid")) {
      if (row.state === "waiting" ? !first : mac !== null && row.claimant !== mac) continue;
      server.send(JSON.stringify({ type: "chat", channel: row.channel, id: row.id } satisfies Nudge));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  /** The open nudge sockets, each with the Mac behind it. */
  #macs(): MacSocket<WebSocket>[] {
    return this.ctx.getWebSockets().map((socket) => {
      const kept = socket.deserializeAttachment() as { mac?: string | null; at?: number } | null;
      return { socket, mac: kept?.mac ?? null, at: kept?.at ?? 0 };
    });
  }

  /** Only a nudge. A missed one loses nothing: the pull is the source of truth. A chat message, an inbox nudge and an approval go to one Mac (channels/macs.ts). */
  nudge(message: Nudge): void {
    const text = JSON.stringify(message);
    const one = message.type === "chat" || message.type === "inbox" || message.type === "approval" ? pickMac(this.#macs(), chosenMac(this.#sql))?.socket : null;
    for (const socket of one ? [one] : this.ctx.getWebSockets()) {
      try {
        socket.send(text);
      } catch {
        // A dead socket is dropped by the runtime.
      }
    }
  }

  /** Whether this Mac takes what a cloud half proposed and no Mac has taken yet (store/inbox.ts). */
  macMayTake(mac: string): boolean { return mayTake(pickMac(this.#macs(), chosenMac(this.#sql)), mac); }

  /** The owner used Opal on the Mac behind this socket. */
  override webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): void {
    if (message === MAC_HERE) chooseMac(this.#sql, (socket.deserializeAttachment() as { mac?: string | null } | null)?.mac ?? null);
  }

  override webSocketClose(socket: WebSocket, code: number): void {
    socket.close(code === 1005 || code === 1006 ? 1000 : code);
  }

  // Chat channels. What the owner typed is sealed like a model key and is only ever opened to call the platform.

  channel(channel: ChannelName): ChannelState { return this.#phone.state(channel); }
  channelConnect(channel: ChannelName, fields: Creds, origin: string): Promise<ChannelState> { this.#at(origin); return this.#phone.connect(channel, fields, origin); }
  channelPair(channel: ChannelName): ChannelState | null { return this.#phone.pair(channel); }
  channelRemove(channel: ChannelName): Promise<boolean> { return this.#phone.remove(channel); }
  channelHook(channel: ChannelName, hooked: Hooked): Promise<Answer | null> { try { this.#at(new URL(hooked.url).origin); } catch { /* no address */ } return this.#phone.hook(channel, hooked); }
  /** Which kind of private link a browser's key opens now, for the worker to route by. */
  linkKind(session: string): Promise<LinkKind | null> { return this.#links.kind(session); }
  /** Something that reached the worker another way than the channel's address: a mail. */
  channelEvent(channel: ChannelName, event: Incoming): Promise<void> { return this.#phone.event(channel, event); }
  channelTake(id: string, claimant?: string): ChannelTaken { return this.#phone.take(id, claimant); }
  /** `reply` is a hatchling's answer to the owner's message: a voice note when they sent one. */
  channelSay(channel: ChannelName, text: string, reply = false, request?: string, operation?: string): Promise<boolean> { return this.#phone.say(channel, text, [], reply, request, operation); }
  /** A voice note on its way out, for a platform that fetches it. */
  channelNote(id: string): Sound | null { return this.#phone.note(id); }
  channels(): ChannelsState { return this.#phone.states(); }
  /** The owner picks where cards go. null when it is not a paired chat. */
  channelMain(channel: ChannelName): ChannelsState | null { return this.#phone.setMain(channel) ? this.#phone.states() : null; }
  /** A cloud run's approval card goes to the main channel, wherever the owner last wrote from. */
  async channelApproval(hatchling: string, name: string, card: Approval): Promise<void> {
    const channel = this.#phone.ownerChannel();
    if (channel) await this.#phone.approval(channel, hatchling, name, card);
  }
  /** What Egg on the Mac asks, and what the owner answered to it in the chat. */
  channelAsk(ask: ChannelAsk): Promise<boolean> { return this.#phone.ask(ask); }
  channelAskDrop(id: string): void { this.#phone.unask(id); }
  channelAnswers(mac?: string): ChannelAnswer[] { return this.#phone.answers(mac); }
  // People a hatchling may message besides the owner: plan/30-reaching-others.md.

  correspondence(after:number) {
    return this.#sql.exec<import("@egg/schema").Correspondence>(`SELECT c.*, t.conversation,
      CASE WHEN c.direction='out' THEN 'owner' ELSE 'contact' END AS senderType FROM correspondence c LEFT JOIN correspondence_targets t ON t.seq=c.seq WHERE c.seq>? ORDER BY c.seq LIMIT 100`,after);
  }
  people(): Promise<People> { return this.#phone.people.state(); }
  peopleSet(owner: string): Promise<People> { this.#phone.people.setOwner(owner); return this.#phone.people.state(); }
  contactAdd(input: ContactPut): Promise<Result<Contact>> { return this.#phone.people.add(input); }
  contactPut(id: string, input: ContactPut): Promise<Result<Contact>> { return this.#phone.people.update(id, input); }
  contactRemove(id: string): boolean { return this.#phone.people.remove(id); }
  contactInvite(id: string): Promise<Result<Contact>> { return this.#phone.people.invite(id); }
  /** A hatchling asks to message someone. */
  message(ask: MessageAsk): Promise<MessageAsked> { return this.#phone.people.ask(ask); }
  messageDecide(id: string, decision: MessageDecision, text?: string): Promise<MessageAsked> { return this.#phone.people.decide(id, decision, text); }

  // Phone calls: plan/40-calls.md.

  calls(): CallRecord[] { return this.#calls.list(); }
  /** A hatchling rings the owner. */
  callRing(ask: CallRing): Promise<CallRung> { return this.#calls.ring(ask); }

  /** One alarm serves the waiting messages and the live calls: it is set to whichever is sooner. */
  async #wake(ms: number): Promise<void> {
    const set = await this.ctx.storage.getAlarm();
    if (set === null || ms < set) await this.ctx.storage.setAlarm(ms);
  }

  // Events in apps that start routines: plan/41-app-events.md. The key is sealed like a model key, and no hatchling can list or use it.

  source(source: SourceName): SourceState { return this.#apps.state(source); }
  sourceConnect(source: SourceName, fields: Record<string, string>, origin: string): Promise<SourceState> { return this.#apps.connect(source, fields, origin); }
  sourceRemove(source: SourceName): Promise<boolean> { return this.#apps.remove(source); }
  sourceApps(source: SourceName, search: string, all = false): Promise<SourceApp[]> { return this.#apps.apps(source, search, all); }
  sourceApp(source: SourceName, app: string): Promise<SourceAppDetail> { return this.#apps.app(source, app); }
  sourceLink(source: SourceName, app: string, back: string): Promise<string> { return this.#apps.link(source, app, back); }
  sourceBack(source: SourceName, app: string): Promise<boolean> { return this.#apps.back(source, app); }
  sourceHook(source: SourceName, hooked: Hooked): Promise<Answer | null> { return this.#apps.hook(source, hooked); }
  /** A hatchling's object says what its file waits for now. An empty list when it is removed. */
  sourceSync(hatchling: string, wants: SourceWant[]): Promise<void> { return this.#apps.sync(hatchling, wants); }

  // Acting in those apps: plan/43-app-actions.md. Whether a run may is its own object's to decide.

  /** With a source, that source's apps only (Settings); without, every app connected by any way. */
  appsSignedIn(source?: SourceName, heartbeat = false): Promise<SourceApp[]> { return source ? this.#actions.signedIn(source, heartbeat) : this.#actions.all(); }
  appActions(app: string, query: string, source: SourceName = "composio"): Promise<SourceAction[]> { return this.#actions.actions(source, app, query); }
  appAction(action: string, source: SourceName = "composio"): Promise<SourceAction | null> { return this.#actions.action(source, action); }
  appRun(action: SourceAction, args: Record<string, unknown>, source: SourceName = "composio", readApp?: string, stamp?: string): Promise<SourceRan> { return this.#actions.run(source, action, args, readApp, stamp); }

  // Apps from Opal's own catalog: plan/58-connections.md. A sign-in is opened only to call the app.

  connections(): ConnectionsState { return this.#connections.state(); }
  connectionAdd(input: ConnectionAdd, origin: string): Promise<ConnectionAdded | { error: string }> { return this.#connections.add(input, origin); }
  connectionKey(slug: string, fields: Record<string, string>): Promise<ConnectionsState | { error: string }> { return this.#connections.putKey(slug, fields); }
  connectionRemove(slug: string): ConnectionsState { return this.#connections.remove(slug); }
  connectionBack(state: string, code: string, iss: string | null): Promise<{ name: string } | { error: string }> { return this.#connections.back(state, code, iss); }

  // The wallet: plan/44-wallet.md. The card is opened only by walletOpen, for a fill the owner said Once to.

  wallet(): WalletState { return this.#wallet.state(); }
  walletPut(input: WalletPut): Promise<WalletState | { error: string }> { return this.#wallet.put(input, this.#copy()); }
  walletEdit(card: string, input: WalletEdit): WalletState | { error: string } { return this.#wallet.edit(card, input); }
  walletRemove(card: string): WalletState { return this.#wallet.remove(card); }
  walletCheck(amount: number, currency: string, card: string): { id: string; label: string } | { error: string } { return this.#wallet.choose(amount, currency, card); }
  paymentAsk(ask: PaymentAsk): Payment { return this.#wallet.ask(ask); }
  payment(hatchling: string, approval: string): Payment | null { return this.#wallet.find(hatchling, approval); }
  walletOpen(hatchling: string, approval: string, more = false): Promise<{ card: WalletCard; payment: Payment } | { error: string }> { return this.#wallet.open(hatchling, approval, more); }
  paymentSettle(hatchling: string, approval: string, state: PaymentState, note: string | null = null): void { this.#wallet.settle(hatchling, approval, state, note); }
  paymentPutBack(hatchling: string, approval: string): void { this.#wallet.putBack(hatchling, approval); }

  // Logins: plan/47-logins.md. A session is opened only by loginOpen, for a login the owner said Once to.

  logins(): LoginsState { return this.#logins.state(); }
  login(site: string): LoginShown | null { return this.#logins.find(site); }
  loginPut(site: string, input: LoginPut): Promise<LoginsState | { error: string }> { return this.#logins.put(site, input); }
  loginRemove(site: string): LoginsState { return this.#logins.remove(site); }
  loginOpen(site: string): Promise<{ login: LoginShown; session: LoginSession } | { error: string }> { return this.#logins.open(site); }

  /** Is a local half likely there to apply a proposal now? Only likely: a sleeping Mac's socket lingers. */
  listening(): boolean { return this.ctx.getWebSockets().length > 0; }

  /** A message the local half did not take in time goes to the cloud half. A live call is looked at. */
  override async alarm(): Promise<void> {
    const next = this.#links.due();
    if (next !== null) await this.#wake(next);
    await this.#phone.due();
    await this.#calls.tick();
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
