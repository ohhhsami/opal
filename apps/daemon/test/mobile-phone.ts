// A reference phone for tests, and a room served the way the worker serves it, both on this machine.
// The phone does what plan/57-phone-app.md says the phone app does; the room is the worker's own logic.
import { DatabaseSync } from "node:sqlite";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocketServer, type WebSocket as Peer } from "ws";
import { hiText, heyText, idOf, randomB64u, readPairLink, ticketText, type MacHey, type MacSays, type PhoneSays } from "@egg/schema/mobile";
import { channelKeys, newDeviceKey, newExchange, Opener, Sealer, signText, verifyHost } from "@egg/schema/mobile-seal";
import { Room, type RoomSocket } from "../../cloud/src/mobile/room.ts";
import { migrateMobile } from "../../cloud/src/store/mobile.ts";
import type { Sql } from "../../cloud/src/store/sql.ts";

type Held = RoomSocket & { tags: string[]; peer: Peer | null; early: string[]; closed: boolean };

const listen = (server: Server): Promise<number> => new Promise((ok) => server.listen(0, "127.0.0.1", () => ok((server.address() as AddressInfo).port)));
const requestOf = (req: IncomingMessage, port: number, body?: Buffer): Request => new Request(`http://127.0.0.1:${port}${req.url}`, {
  method: req.method, headers: Object.entries(req.headers).filter(([, v]) => typeof v === "string") as [string, string][], body: body?.length ? new Uint8Array(body) : undefined,
});

/** The worker's room logic behind a local server. `stop()` closes it. */
export async function localRoom(): Promise<{ url: string; room: Room; stop(): void }> {
  const db = new DatabaseSync(":memory:");
  const sql: Sql = { exec: (q, ...p) => db.prepare(q).all(...(p as never[])) as never[] };
  migrateMobile(sql);
  const held: Held[] = [];
  let pending: Held | null = null;
  const room = new Room({
    sql, now: () => Date.now(), ice: async () => [{ urls: "stun:stun.cloudflare.com:3478" }],
    accept: (tags) => {
      const socket: Held = {
        tags, peer: null, early: [], closed: false,
        send(d) { if (this.closed) throw new Error("closed"); if (this.peer) this.peer.send(d); else this.early.push(d); },
        close(code = 1000, reason) { if (this.closed) return; this.closed = true; this.peer?.close(code, reason); },
      };
      held.push(socket);
      pending = socket;
      return { socket, response: new Response(null, { status: 200 }) };
    },
    sockets: (tag) => held.filter((s) => !s.closed && s.tags.includes(tag)),
  });
  const wss = new WebSocketServer({ noServer: true });
  let port = 0;
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => void room.fetch(requestOf(req, port, Buffer.concat(chunks))).then(async (answer) => {
      res.writeHead(answer.status, { "content-type": answer.headers.get("content-type") ?? "text/plain" }).end(await answer.text());
    }));
  });
  server.on("upgrade", (req, raw, head) => void room.fetch(requestOf(req, port)).then((answer) => {
    const socket = pending;
    pending = null;
    if (answer.status !== 200 || !socket) { raw.end(`HTTP/1.1 ${answer.status} No\r\n\r\n`); return; }
    wss.handleUpgrade(req, raw, head, (peer) => {
      socket.peer = peer;
      for (const d of socket.early.splice(0)) peer.send(d);
      peer.on("message", (data) => void room.heard(socket.tags, String(data)));
      peer.on("close", () => { socket.closed = true; room.gone(socket.tags); });
    });
  }));
  port = await listen(server);
  return { url: `http://127.0.0.1:${port}`, room, stop: () => { for (const s of held) s.peer?.terminate(); wss.close(); server.close(); } };
}

const wait = async <T>(ready: () => T | null | undefined | false | Promise<T | null | undefined | false>, ms = 4000): Promise<T> => {
  const end = Date.now() + ms;
  for (;;) {
    const got = await ready();
    if (got) return got;
    if (Date.now() > end) throw new Error("waited too long");
    await new Promise((r) => setTimeout(r, 10));
  }
};

/** A phone: its own device key, the host key it pinned from the QR, and its sealed channel once open. */
export class TestPhone {
  device = "";
  room = "";
  hostKey = "";
  #key: CryptoKey | null = null;
  pub = "";
  push = "";
  heard: MacSays[] = [];
  clear: unknown[] = [];
  socket: WebSocket | null = null;
  #seal: Sealer | null = null;
  #open: Opener | null = null;
  lastFrame = "";

  async make(): Promise<this> {
    const made = await newDeviceKey();
    this.#key = made.key; this.pub = made.pub; this.device = await idOf(made.pub);
    return this;
  }

  /** Reads the QR and gives the room the code and this phone's key. Returns the number to show, and the pairing. */
  async scan(link: string, name = "Test phone"): Promise<{ pair: string; status: number }> {
    const read = readPairLink(link)!;
    this.room = read.room; this.hostKey = read.hostKey;
    const res = await fetch(`${this.room}/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: read.code, pub: this.pub, name }) });
    const body = await res.json() as { pair?: string };
    return { pair: body.pair ?? "", status: res.status };
  }

  async paired(pair: string): Promise<string> {
    return (await (await fetch(`${this.room}/pair/${pair}`)).json() as { state: string }).state;
  }

  async ticket(signer: CryptoKey | null = this.#key): Promise<string | null> {
    const mac = this.room.split("/").pop()!;
    const at = Date.now();
    const res = await fetch(`${this.room}/ticket`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ device: this.device, at, sig: await signText(signer!, ticketText(mac, this.device, at)) }) });
    return res.ok ? (await res.json() as { ticket: string }).ticket : null;
  }

  /** Opens the socket and says `hi`. `forged` signs it with another key. True once the Mac's `hey` checks out. */
  async connect(forged = false): Promise<boolean> {
    const ticket = await this.ticket();
    if (!ticket) return false;
    const mac = this.room.split("/").pop()!;
    const socket = new WebSocket(`${this.room.replace(/^http/, "ws")}/phone?ticket=${ticket}`);
    this.socket = socket;
    const opened = new Promise((ok, no) => { socket.addEventListener("open", ok); socket.addEventListener("error", no); });
    socket.addEventListener("message", (event) => { this.#line = this.#line.then(() => this.#took(String(event.data))); });
    await opened;
    const mine = await newExchange();
    const nonce = randomB64u(16);
    const signer = forged ? (await newDeviceKey()).key : this.#key!;
    socket.send(JSON.stringify({ t: "hi", device: this.device, e: mine.pub, nonce, sig: await signText(signer, hiText(mac, this.device, mine.pub, nonce)) }));
    const hey = await wait(() => this.clear[0] as MacHey | undefined);
    if (hey.t !== "hey") return false;
    if (!(await verifyHost(this.hostKey, heyText(mac, this.device, mine.pub, hey.e, nonce), hey.sig))) return false;
    const keys = await channelKeys(mine.key, hey.e, nonce);
    this.#seal = new Sealer(keys.p2m);
    this.#open = new Opener(keys.m2p);
    for (const frame of this.#early.splice(0)) await this.#took(frame);
    this.push = (await wait(() => this.heard.find((m) => m.t === "keys")) as { push: string }).push;
    return true;
  }

  #early: string[] = [];
  #line: Promise<void> = Promise.resolve();
  async #took(data: string): Promise<void> {
    if (!this.#open) {
      try { this.clear.push(JSON.parse(data)); } catch { this.#early.push(data); }
      return;
    }
    const message = await this.#open.open<MacSays>(data);
    if (message) this.heard.push(message);
  }

  async say(message: PhoneSays): Promise<string> {
    const frame = await this.#seal!.seal(message);
    this.lastFrame = frame;
    this.socket!.send(frame);
    return frame;
  }

  async ask(method: string, path: string, body?: string): Promise<Extract<MacSays, { t: "res" }>> {
    const id = randomB64u(6);
    await this.say({ t: "ask", id, method, path, body });
    return wait(() => this.heard.find((m): m is Extract<MacSays, { t: "res" }> => m.t === "res" && m.id === id));
  }

  async inbox(): Promise<string[]> {
    const ticket = await this.ticket();
    const res = await fetch(`${this.room}/inbox`, { headers: { authorization: `Bearer ${ticket}` } });
    return (await res.json() as { pushes: { blob: string }[] }).pushes.map((p) => p.blob);
  }
}

export { wait };
