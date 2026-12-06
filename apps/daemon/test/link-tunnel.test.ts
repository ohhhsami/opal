// The Mac's end of a private link: it answers through one socket, for one link, and stops when told. plan/52-private-links.md.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocketServer, type WebSocket as Peer } from "ws";
import { frame, FRAME, LINK_MS, unframe, type TunnelDown, type TunnelUp } from "@egg/schema";
import { LinkTunnel } from "../src/cloud/link-tunnel.ts";

const closers: (() => void)[] = [];
afterEach(() => { for (const close of closers.splice(0)) close(); });
const until = async (ready: () => boolean, ms = 3000): Promise<void> => {
  const end = Date.now() + ms;
  while (!ready()) { if (Date.now() > end) throw new Error("waited too long"); await new Promise((r) => setTimeout(r, 10)); }
};
const listen = (server: Server): Promise<number> => new Promise((ok) => server.listen(0, "127.0.0.1", () => ok((server.address() as AddressInfo).port)));

/** Opal on this Mac, and the worker's tunnel address, both as small local servers. */
async function world() {
  const asked: string[] = [];
  const screens: Peer[] = [];
  const opal = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      asked.push(`${req.method} ${req.url} ${body}`.trim());
      if (req.url === "/big") { res.writeHead(200, { "content-type": "application/octet-stream" }); return void res.end(Buffer.alloc(600 * 1024, 7)); }
      res.writeHead(req.url === "/gone" ? 404 : 200, { "content-type": "text/plain", "x-seen": req.headers["x-mine"] ?? "" });
      res.end(`you asked ${req.url}`);
    });
  });
  const screen = new WebSocketServer({ noServer: true });
  opal.on("upgrade", (req, socket, head) => {
    asked.push(`UPGRADE ${req.url}`);
    screen.handleUpgrade(req, socket, head, (ws) => { screens.push(ws); ws.on("message", (data, binary) => ws.send(binary ? data : `heard ${String(data)}`, { binary })); });
  });
  const opalPort = await listen(opal);

  const tunnels: { peer: Peer; auth: string; path: string; up: TunnelUp[]; bytes: Uint8Array[] }[] = [];
  const worker = createServer();
  const wss = new WebSocketServer({ server: worker });
  wss.on("connection", (peer, req) => {
    const held = { peer, auth: req.headers.authorization ?? "", path: req.url ?? "", up: [] as TunnelUp[], bytes: [] as Uint8Array[] };
    tunnels.push(held);
    peer.on("message", (data, binary) => {
      if (binary) return void held.bytes.push(new Uint8Array(data as Buffer));
      try { held.up.push(JSON.parse(String(data)) as TunnelUp); } catch { /* a ping */ }
    });
  });
  const workerPort = await listen(worker);
  const state = { base: `http://127.0.0.1:${opalPort}` as string | null };
  const tunnel = new LinkTunnel({ at: (id) => ({ url: `ws://127.0.0.1:${workerPort}/links/${id}/tunnel`, token: "secret" }), base: () => state.base });
  closers.push(() => { tunnel.close(); for (const t of tunnels) t.peer.terminate(); for (const s of screens) s.terminate(); wss.close(); screen.close(); worker.close(); opal.close(); });
  const down = (n: number, message: TunnelDown) => tunnels[n]!.peer.send(JSON.stringify(message));
  const bodyOf = (n: number, request: number) => Buffer.concat(tunnels[n]!.bytes.map((b) => unframe(b)!).filter((f) => f.n === request && f.kind === FRAME.body).map((f) => f.payload));
  return { tunnel, tunnels, asked, screens, state, down, bodyOf };
}

describe("the Mac's end of a private link", () => {
  it("opens one socket for the link, with its token, and answers what comes down it", async () => {
    const w = await world();
    w.tunnel.open("lk_1", Date.now() + LINK_MS);
    await until(() => w.tunnels.length === 1);
    expect(w.tunnels[0]!.path).toBe("/links/lk_1/tunnel");
    expect(w.tunnels[0]!.auth).toBe("Bearer secret");
    expect(w.tunnel.live).toBe("lk_1");
    w.down(0, { t: "req", n: 1, method: "POST", path: "/api/thing?x=1", headers: [["x-mine", "yes"], ["content-type", "text/plain"]] });
    w.tunnels[0]!.peer.send(frame(1, FRAME.body, new TextEncoder().encode("hello")));
    w.down(0, { t: "end", n: 1 });
    await until(() => w.tunnels[0]!.up.some((u) => u.t === "end" && u.n === 1));
    expect(w.asked).toEqual(["POST /api/thing?x=1 hello"]);
    const res = w.tunnels[0]!.up[0]!;
    expect(res.t === "res" && res.status).toBe(200);
    expect(res.t === "res" && Object.fromEntries(res.headers)["x-seen"]).toBe("yes");
    expect(w.bodyOf(0, 1).toString()).toBe("you asked /api/thing?x=1");
  });

  it("sends a large body in pieces, and passes an error as it is", async () => {
    const w = await world();
    w.tunnel.open("lk_1", Date.now() + LINK_MS);
    await until(() => w.tunnels.length === 1);
    w.down(0, { t: "req", n: 1, method: "GET", path: "/big", headers: [] });
    w.down(0, { t: "end", n: 1 });
    w.down(0, { t: "req", n: 2, method: "GET", path: "/gone", headers: [] });
    w.down(0, { t: "end", n: 2 });
    await until(() => w.tunnels[0]!.up.filter((u) => u.t === "end").length === 2);
    expect(w.bodyOf(0, 1).length).toBe(600 * 1024);
    expect(w.tunnels[0]!.bytes.filter((b) => unframe(b)!.n === 1).length).toBeGreaterThan(2);
    expect(w.tunnels[0]!.up.find((u) => u.t === "res" && u.n === 2)).toMatchObject({ status: 404 });
  });

  it("refuses what a link never carries, without asking Opal", async () => {
    const w = await world();
    w.tunnel.open("lk_1", Date.now() + LINK_MS);
    await until(() => w.tunnels.length === 1);
    const paths = ["/api/wallet", "/api/keys/anthropic", "/api/logins", "/api/terminal", "/api/cloud/h_a/shell", "//api/wallet", "/x/../api/wallet", "/api//wallet", "/api/%77allet", "/API/wallet", "//evil.example/x", "http://evil.example/x"];
    paths.forEach((path, i) => { w.down(0, { t: "req", n: i + 1, method: "GET", path, headers: [] }); w.down(0, { t: "end", n: i + 1 }); });
    w.down(0, { t: "ws", n: 50, path: "/api/terminal", protocols: [] });
    await until(() => w.tunnels[0]!.up.filter((u) => u.t === "end").length === paths.length && w.tunnels[0]!.up.some((u) => u.t === "ws-close"));
    expect(w.tunnels[0]!.up.filter((u) => u.t === "res").map((u) => u.t === "res" && u.status)).toEqual(paths.map(() => 403));
    expect(w.asked).toEqual([]);
  });

  it("joins a helper's screen, and closes it with the browser's", async () => {
    const w = await world();
    w.tunnel.open("lk_1", Date.now() + LINK_MS);
    await until(() => w.tunnels.length === 1);
    w.down(0, { t: "ws", n: 3, path: "/api/cloud/h_a/screen", protocols: [] });
    // Sent before the socket here is open: it waits its turn.
    w.tunnels[0]!.peer.send(frame(3, FRAME.text, new TextEncoder().encode("first")));
    w.tunnels[0]!.peer.send(frame(3, FRAME.binary, new Uint8Array([9, 8])));
    await until(() => w.tunnels[0]!.bytes.length === 2);
    expect(w.asked).toEqual(["UPGRADE /api/cloud/h_a/screen"]);
    const [text, binary] = w.tunnels[0]!.bytes.map((b) => unframe(b)!);
    expect([text!.n, text!.kind, new TextDecoder().decode(text!.payload)]).toEqual([3, FRAME.text, "heard first"]);
    expect([binary!.kind, [...binary!.payload]]).toEqual([FRAME.binary, [9, 8]]);
    let closed = false;
    w.screens[0]!.on("close", () => (closed = true));
    w.down(0, { t: "ws-close", n: 3 });
    await until(() => closed);
  });

  it("stops when the link is over, and does not come back", async () => {
    const w = await world();
    w.tunnel.open("lk_1", Date.now() + LINK_MS);
    await until(() => w.tunnels.length === 1);
    let closed = false;
    w.tunnels[0]!.peer.on("close", () => (closed = true));
    w.down(0, { t: "over" });
    await until(() => closed);
    expect(w.tunnel.live).toBeNull();
    await new Promise((r) => setTimeout(r, 1200));
    expect(w.tunnels).toHaveLength(1);
  });

  it("comes back when the socket drops while the link lives, and answers one link at a time", async () => {
    const w = await world();
    w.tunnel.open("lk_1", Date.now() + LINK_MS);
    await until(() => w.tunnels.length === 1);
    w.tunnels[0]!.peer.terminate();
    await until(() => w.tunnels.length === 2, 4000);
    expect(w.tunnels[1]!.path).toBe("/links/lk_1/tunnel");
    let closed = false;
    w.tunnels[1]!.peer.on("close", () => (closed = true));
    w.tunnel.open("lk_2", Date.now() + LINK_MS);
    await until(() => w.tunnels.length === 3 && closed);
    expect(w.tunnels[2]!.path).toBe("/links/lk_2/tunnel");
    expect(w.tunnel.live).toBe("lk_2");
  });

  it("never outlives a link's five minutes, whatever it is told", async () => {
    const w = await world();
    let now = 1000;
    const timed = new LinkTunnel({ at: () => ({ url: "ws://127.0.0.1:9/none", token: "x" }), base: () => null, now: () => now, connect: () => { throw new Error("no socket"); } });
    timed.open("lk_9", now + 60 * 60_000);
    expect((timed as unknown as { until: number }).until).toBe(1000 + LINK_MS);
    now += LINK_MS;
    await new Promise((r) => setTimeout(r, 1100));
    expect(timed.live).toBeNull();
    timed.close();
    void w;
  });

  it("says Opal is not serving when it is not", async () => {
    const w = await world();
    w.state.base = null;
    w.tunnel.open("lk_1", Date.now() + LINK_MS);
    await until(() => w.tunnels.length === 1);
    w.down(0, { t: "req", n: 1, method: "GET", path: "/", headers: [] });
    w.down(0, { t: "end", n: 1 });
    await until(() => w.tunnels[0]!.up.some((u) => u.t === "end"));
    expect(w.tunnels[0]!.up[0]).toMatchObject({ t: "res", status: 503 });
  });
});
