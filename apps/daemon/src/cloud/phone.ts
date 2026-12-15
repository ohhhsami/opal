import { appsChanged } from "./app-access.ts";
// The owner talking to Opal from a chat app. The channel lives in a cloud worker: the owner's own, else the shared
// one (reach.ts). This side keeps the nudge socket open, takes a message while Egg is running so Opal itself
// answers, and when signed in looks after the cloud half that answers when Egg is not. Design: plan/23-channels.md.
import { SESSION_HEADER, CHANNELS, MAC_HEADER, MAC_HERE, type ChannelName, type ChannelState, type ChannelTaken, type Hatchling, type Nudge, OWN_CHANNELS, PHONE_HATCHLING } from "@egg/schema";
import { saveSettings } from "../config.ts";
import { HttpError, type Router } from "../http/router.ts";
import { ownApi } from "../http/self.ts";
import type { Services } from "../services.ts";
import { CallLog } from "./call-log.ts";
import { ChatAsks } from "./chat-asks.ts";
import { LinkTunnel } from "./link-tunnel.ts";
import { Calls } from "./calls.ts";
import { PeopleLink, peopleRoutes } from "./people.ts";

// Node's own WebSocket takes request headers. The browser typing that is in scope does not know that.
const Socket = WebSocket as unknown as new (url: string, init: { headers: Record<string, string> }) => WebSocket;
const PING_MS = 30_000;
/** "Here" is said at most this often: enough for the worker to know which Mac the owner is at. */
const HERE_MS = 60_000;
const SPOKEN = "They sent a voice note. Their words here are what was heard, so a name may be misspelt. Your answer is read aloud to them: a few sentences, nothing that only reads well.";
const FROM_PHONE = "The user sent this from their phone, through a chat app. They cannot see the app or the canvas now. Answer in short plain sentences that hold what they need to read. No emoji, no markdown. Make no canvas card unless they ask for something to find later.";

/** `hook` is the address a platform calls: some are pasted into the platform's own console by the owner. */
/** `main` is where cards go: the channel the owner picked, else the first they paired. */
/** `own` names where keys are stored. `background` enables calls, mail and cloud replies. */
export type PhoneStatus = { cloud: boolean; own: boolean; background: boolean; channels: (ChannelState & { hook: string })[]; main: ChannelName | null; reads: string[]; collections: { id: string; name: string }[] };

/** What a typed reply reads as in a chat: no canvas blocks, no code fences. */
export function plain(text: string): string {
  return text.replace(/<canvas[\s\S]*?(<\/canvas>|$)/gi, " ").replace(/```[\s\S]*?(```|$)/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

export class Phone {
  private s: Services;
  private socket: WebSocket | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private ping: ReturnType<typeof setInterval> | null = null;
  private heard = 0;
  private wait = 2000;
  private closed = true;
  /** When the owner last used Opal on this Mac, and when the worker was last told. */
  private usedAt = 0;
  private toldAt = 0;
  /** People a hatchling may message besides the owner, kept in the worker beside the channels. */
  readonly people: PeopleLink;
  /** Who is in a phone booth in the room now. */
  readonly calls: Calls;
  /** Real phone calls: their voice time for the ledger, and the booth while one is live. */
  readonly callLog: CallLog;
  /** True once the owner's phone is paired for calls, as last read. Hatchlings then have `call_owner`. */
  callPaired = false;
  /** Changes that wait for a yes here, asked in the owner's main channel too. */
  readonly asks: ChatAsks;
  /** The main channel, as last read. */
  private main: ChannelName | null = null;
  /** Answers a private link to Opal, for as long as one lives (plan/52-private-links.md). */
  readonly link: LinkTunnel;
  constructor(services: Services) {
    this.s = services; this.people = new PeopleLink(services); this.calls = new Calls(services); this.callLog = new CallLog(services); this.asks = new ChatAsks(services);
    this.link = new LinkTunnel({
      at: (id) => { const { url, token } = services.reach.socket(); return { url: url.replace(/\/nudge$/, `/links/${id}/tunnel`), token, headers: this.session() }; },
      base: () => ownApi()?.base ?? null,
    });
  }

  get on(): boolean { return !!this.s.settings.phone?.on; }
  get reads(): string[] { return (this.s.settings.phone?.reads ?? []).filter((c) => !!this.s.egg.definition.collections[c]); }

  /**
   * Opal as its cloud half knows it: the same hatchling, able to browse, and able to see only the
   * collections the owner ticked. null until a channel is connected. It only ever proposes, like any cloud half.
   */
  half(): Hatchling | null {
    const first = this.s.egg.definition.hatchlings[PHONE_HATCHLING];
    if (!first || !this.on) return null;
    if (first.runs === "cloud+local") return first;
    return { ...first, runs: "cloud+local", scope: { ...first.scope, read: this.reads, write: this.reads, internet: true } };
  }

  async status(): Promise<PhoneStatus> {
    const collections = Object.values(this.s.egg.definition.collections).map((c) => ({ id: c.id, name: c.name }));
    const reach = this.s.reach, own = reach.own, background = this.s.cloud.connected;
    if (!reach.connected) return { cloud: false, own, background, channels: [], main: null, reads: this.reads, collections };
    // Nothing is asked of the shared worker before something is kept there: every channel is as it starts.
    const got: { channels?: ChannelState[]; main?: ChannelName | null } = reach.begun ? await reach.call("GET", "/channels")
      : { channels: CHANNELS.map((channel) => ({ channel, bot: null, paired: false, code: null, codeExpiresAt: null, link: null })) };
    const main = got.main ?? null, channels = (got.channels ?? []).filter((c) => background || !OWN_CHANNELS.includes(c.channel));
    this.main = main;
    const origin = await reach.origin();
    // The cloud half is kept for as long as any channel is connected.
    const on = channels.some((c) => !!c.bot);
    this.callPaired = channels.some((c) => c.channel === "call" && c.paired);
    if (on !== this.on && (on || this.on)) this.save({ on, reads: this.reads });
    return { cloud: true, own, background, channels: channels.map((c) => ({ ...c, hook: `${origin}/channel/${c.channel}` })), main, reads: this.reads, collections };
  }

  /** Hands what the owner typed to the worker, which keeps it, and gives Opal its cloud half. */
  async connect(channel: ChannelName, fields: Record<string, string>): Promise<PhoneStatus> {
    await this.s.reach.call("PUT", `/channels/${channel}`, { fields });
    this.save({ on: true, reads: this.reads });
    await this.provision();
    await this.s.reach.call("POST", `/channels/${channel}/pair`);
    this.listen();
    return this.status();
  }

  async pair(channel: ChannelName): Promise<PhoneStatus> {
    await this.s.reach.call("POST", `/channels/${channel}/pair`);
    return this.status();
  }

  async remove(channel: ChannelName): Promise<PhoneStatus> {
    await this.s.reach.call("DELETE", `/channels/${channel}`);
    return this.status();
  }

  /** The owner picks the main channel: where approval cards go. */
  async setMain(channel: ChannelName): Promise<PhoneStatus> {
    await this.s.reach.call("POST", `/channels/${channel}/main`);
    return this.status();
  }

  /** A line to the owner on their main channel, unasked. Nothing when no chat is paired. */
  async tell(text: string): Promise<void> {
    if (!this.main) await this.status();
    if (this.main) await this.s.reach.call("POST", `/channels/${this.main}/say`, { text: text.slice(0, 12_000) });
  }

  /** Which collections the cloud half may see. The digest goes up again at once. */
  async allow(collections: string[]): Promise<PhoneStatus> {
    this.save({ on: this.on, reads: collections.filter((c) => !!this.s.egg.definition.collections[c]) });
    await this.provision().catch(() => undefined);
    return this.status();
  }

  private save(phone: { on: boolean; reads: string[] }): void {
    this.s.settings = { ...this.s.settings, phone };
    saveSettings({ phone });
  }

  /** The cloud half is a computer of Opal’s. */
  private async provision(): Promise<void> {
    const half = this.half();
    if (half && this.s.cloud.connected) await this.s.cloud.provision(half);
  }

  /** Start listening after the first write if the service is running. */
  resume(): void { if (!this.closed) this.listen(); }

  private session(): Record<string, string> {
    return this.s.reach.computers ? { [SESSION_HEADER]: this.s.keys.networkToken! } : {};
  }

  /** Keeps one socket to the worker open while Egg runs. It carries nudges only: each is followed by a pull or a take. */
  listen(): void {
    this.closed = false;
    if (this.socket || !this.s.reach.begun) return;
    const { url, token } = this.s.reach.socket();
    let socket: WebSocket;
    try { socket = new Socket(url, { headers: { ...this.session(), authorization: `Bearer ${token}`, [MAC_HEADER]: this.mac() } }); } catch { return this.retry(); }
    this.socket = socket;
    socket.addEventListener("open", () => {
      if (this.socket !== socket) return;
      this.wait = 2000;
      this.heard = Date.now();
      // The owner used Opal here while the socket was down: chat messages still come here.
      if (this.usedAt > this.toldAt) this.tellHere();
      // Whatever was proposed while this Mac slept is waiting. This is the wake.
      if (this.s.cloud.connected) void this.s.cloud.pullAll().catch(() => undefined);
      void this.people.refresh().catch(() => undefined);
      void this.callLog.refresh().catch(() => undefined);
      void this.status().catch(() => undefined);
      // Answers given in the chat while this Mac slept.
      void this.asks.take().catch(() => undefined);
      this.ping = setInterval(() => {
        // A Mac that slept comes back to a socket that is gone without a word. Silence for two pings means that.
        if (Date.now() - this.heard > PING_MS * 2.5) return socket.close();
        try { socket.send("ping"); } catch { socket.close(); }
      }, PING_MS);
    });
    socket.addEventListener("message", (e) => {
      if (this.socket !== socket) return;
      this.heard = Date.now();
      if (typeof e.data !== "string" || e.data === "pong") return;
      try { void this.nudged(JSON.parse(e.data) as Nudge).catch(() => undefined); } catch { /* not a nudge */ }
    });
    const gone = () => { if (this.socket !== socket) return; this.socket = null; if (this.ping) clearInterval(this.ping); this.ping = null; this.retry(); };
    socket.addEventListener("close", gone);
    socket.addEventListener("error", () => { try { socket.close(); } catch { /* already closed */ } gone(); });
  }

  private retry(): void {
    if (this.closed || this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.listen(); }, this.wait);
    this.wait = Math.min(this.wait * 2, 60_000);
  }

  close(): void {
    this.closed = true;
    this.calls.close();
    this.link.close();
    this.drop();
  }

  /** Chat apps live somewhere else now (reach.ts): the socket goes there. */
  moved(): void {
    this.drop();
    this.link.close();
    this.main = null;
    this.callPaired = false;
    this.people.last = null;
    this.calls.phone(null);
    this.wait = 2000;
    if (!this.closed) this.listen();
  }

  private drop(): void {
    if (this.timer) clearTimeout(this.timer);
    if (this.ping) clearInterval(this.ping);
    this.timer = this.ping = null;
    const socket = this.socket;
    this.socket = null;
    try { socket?.close(1000); } catch { /* already closed */ }
  }

  /** A nudge says something is new. What is new is always fetched, never trusted from the nudge. */
  async nudged(n: Nudge): Promise<void> {
    if (n.type === "chat") return this.take(n.channel, n.id);
    if (n.type === "people") return this.people.refresh();
    if (n.type === "call") return this.callLog.refresh();
    if (n.type === "answer") return this.asks.take();
    if (n.type === "apps") return appsChanged(this.s);
    if (n.type === "login") return void this.s.logins.renew(n.site).catch(() => false);
    if (n.type === "link") return void (this.s.cloud.connected && this.link.open(n.id, n.until));
    const h = n.hatchling === PHONE_HATCHLING ? this.half() : this.s.egg.definition.hatchlings[n.hatchling];
    if (!h || h.runs !== "cloud+local") return;
    if (n.type === "inbox") await this.s.cloud.pull(h);
    else await this.s.cloud.seeApprovals(h.id);
  }

  /** This Mac's name to the worker. Kept, so the worker knows it again after a restart (plan/23-channels.md, "Several Macs"). */
  mac(): string {
    const db = this.s.egg.db;
    let mac = db.meta("phone:claimant");
    if (!mac) { mac = crypto.randomUUID(); db.setMeta("phone:claimant", mac); }
    return mac;
  }

  /** The owner used Opal on this Mac: messages from the chat come here while it is connected. */
  here(): void {
    this.usedAt = Date.now();
    if (this.usedAt - this.toldAt >= HERE_MS) this.tellHere();
  }

  private tellHere(): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    try { this.socket.send(MAC_HERE); this.toldAt = Date.now(); } catch { /* told when it opens again */ }
  }

  /** Egg is running, so Opal answers itself. The worker gives the message to one side only, and to one Mac. */
  async take(channel: ChannelName, id: string): Promise<void> {
    const db = this.s.egg.db, claimant = this.mac();
    const taken = await this.s.reach.call<ChannelTaken>("POST", `/channels/${channel}/take/${id}`, { claimant });
    if (!taken.ok) return;
    if (!this.s.steps.get(id)) db.transaction(() => {
      this.s.stage.bubble("user", taken.text, { channel });
      const extra = [FROM_PHONE, taken.spoken ? SPOKEN : ""].filter(Boolean).join("\n\n");
      this.s.steps.queue({ hatchling: PHONE_HATCHLING, request: taken.text, origin: "chat", intakeId: id, busy: "beside",
        replyTo: this.s.runs.beginTurn(this.s.stage.thread, taken.text), extra, channel }, undefined, undefined, id);
      db.run("INSERT OR IGNORE INTO phone_replies(request,channel) VALUES(?,?)", id, channel);
      this.calls.ownerLine(channel, "in", taken.text);
    });
    await this.s.steps.dispatch(id);
    await this.flush();
  }

  private sending = new Set<string>();
  async flush(): Promise<void> {
    const db = this.s.egg.db;
    const ready = db.all<{request: string; channel: ChannelName; result: string | null; status: string; note: string; said: string | null; result_id: string | null}>(`SELECT p.*,s.result,q.status,q.note,q.said,q.result_id FROM phone_replies p
      JOIN work_steps s ON s.id=p.request LEFT JOIN requests q ON q.id=p.request
      WHERE p.delivery='pending' AND s.state IN ('verified','blocked') AND COALESCE(q.status,'')!='working'`);
    for (const row of ready) {
      if (this.sending.has(row.request)) continue;
      this.sending.add(row.request);
      try {
        const text = plain((row.status === "open" ? row.note : row.result_id || row.said || row.result) || "The requested result is unverified.");
        const reply = await this.s.reach.call<{sent: boolean}>("POST", `/channels/${row.channel}/say`, { text: text.slice(0,12000), reply: true, request: row.request });
        db.run("UPDATE phone_replies SET delivery=? WHERE request=?", reply.sent ? "sent" : "unknown", row.request);
        if (reply.sent) this.calls.ownerLine(row.channel, "out", text);
      } catch { /* The hub reconciles retries by request ID. */ }
      finally { this.sending.delete(row.request); }
    }
  }
}

export function phoneRoutes(r: Router, services: () => Services): void {
  const phone = () => services().phone;
  /** What the cloud says, in the owner's words. */
  const said = (e: Error): HttpError => {
    let text = e.message;
    try { text = (JSON.parse(/\{.*\}/s.exec(e.message)?.[0] ?? "") as { error?: string }).error ?? text; } catch { /* Not the worker's own answer. */ }
    return new HttpError(409, text.slice(0, 160) || "The cloud did not answer");
  };
  const connected = () => { if (!services().reach.connected) throw new HttpError(400, "Set up the cloud first"); };
  r.get("/api/channels", () => phone().status().catch((e: Error) => { throw said(e); }));
  const channel = (name: string | undefined): ChannelName => {
    if (!(CHANNELS as readonly string[]).includes(name ?? "")) throw new HttpError(404, "No such channel");
    return name as ChannelName;
  };
  const trimmed = (fields: unknown): Record<string, string> => Object.fromEntries(Object.entries(fields && typeof fields === "object" ? fields : {}).map(([k, v]) => [k, String(v ?? "").trim()]));
  r.post("/api/channels/reads", async (c) => { const { collections } = await c.body<{ collections?: unknown }>(); return phone().allow(Array.isArray(collections) ? collections.map(String) : []).catch((e: Error) => { throw said(e); }); });
  // After "reads", which is not a channel.
  r.post("/api/channels/:channel", async (c) => { connected(); const { fields } = await c.body<{ fields?: unknown }>(); return phone().connect(channel(c.params.channel), trimmed(fields)).catch((e: Error) => { throw said(e); }); });
  r.post("/api/channels/:channel/main", (c) => { connected(); return phone().setMain(channel(c.params.channel)).catch((e: Error) => { throw said(e); }); });
  r.post("/api/channels/:channel/pair", (c) => { connected(); return phone().pair(channel(c.params.channel)).catch((e: Error) => { throw said(e); }); });
  r.delete("/api/channels/:channel", (c) => { connected(); return phone().remove(channel(c.params.channel)).catch((e: Error) => { throw said(e); }); });
  peopleRoutes(r, services, said);
  // Who is in a phone booth now, for a page that opens mid-call.
  r.get("/api/calls", () => ({ calls: phone().calls.list() }));
}
