import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import { App } from "../src/app.ts";
import { attachScreenProxy, WatchFilter } from "../src/cloud/screen-proxy.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const TOKEN = "test-cloud-token";
const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const listen = (server: Server) => new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));
const until = async (done: () => boolean) => { for (let i = 0; i < 400 && !done(); i++) await new Promise((r) => setTimeout(r, 5)); if (!done()) throw new Error("timed out"); };

// What a viewer and a controller both send: the handshake, then format, encodings and an update request.
const version = Buffer.from("RFB 003.008\n", "latin1");
const security = Buffer.from([1]);
const init = Buffer.from([1]);
const pixelFormat = Buffer.from([0, 0, 0, 0, 32, 24, 0, 1, 0, 255, 0, 255, 0, 255, 16, 8, 0, 0, 0, 0]);
const encodings = Buffer.from([2, 0, 0, 2, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0x21]);
const updateRequest = Buffer.from([3, 1, 0, 0, 0, 0, 4, 0, 3, 0]);
const fence = Buffer.from([248, 0, 0, 0, 0, 0, 0, 1, 2, 7, 7]);
// Input: a key, a pointer move with a button, a pointer event with the extended buttons, a paste, and a QEMU key.
const key = Buffer.from([4, 1, 0, 0, 0, 0, 0, 0x61]);
const pointer = Buffer.from([5, 1, 0, 10, 0, 20]);
const pointerExtended = Buffer.from([5, 0x81, 0, 10, 0, 20, 1]);
const paste = Buffer.from([6, 0, 0, 0, 0, 0, 0, 5, ...Buffer.from("hello")]);
const qemuKey = Buffer.from([255, 0, 0, 1, 0, 0, 0, 0x61, 0, 0, 0, 0x1e]);
const session = [version, security, init, pixelFormat, encodings, key, pointer, updateRequest, pointerExtended, paste, fence, qemuKey, updateRequest];
const viewerOnly = Buffer.concat([version, security, init, pixelFormat, encodings, updateRequest, fence, updateRequest]);

type Seen = { request: IncomingMessage; socket: WebSocket; bytes: () => Buffer; closed: number | null };

/** A cloud worker's screen route: it wants the bearer token, greets like a VNC server and records what arrives. */
async function fakeCloud() {
  const seen: Seen[] = [];
  const upgrades: IncomingMessage[] = [];
  const server = createServer();
  const sockets = new WebSocketServer({ noServer: true });
  server.on("upgrade", (request, socket, head) => {
    upgrades.push(request);
    if (request.headers.authorization !== `Bearer ${TOKEN}`) { socket.end("HTTP/1.1 401 Unauthorized\r\n\r\n"); return; }
    sockets.handleUpgrade(request, socket, head, (ws) => {
      const got: Buffer[] = [];
      const entry: Seen = { request, socket: ws, bytes: () => Buffer.concat(got), closed: null };
      ws.on("message", (data) => got.push(data as Buffer));
      ws.on("close", (code) => { entry.closed = code; });
      seen.push(entry);
      ws.send(version);
    });
  });
  const port = await listen(server);
  return { seen, upgrades, url: `http://127.0.0.1:${port}/`, close: () => { for (const c of sockets.clients) c.terminate(); server.close(); } };
}

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => { for (const clean of cleanups.splice(0).reverse()) await clean(); });

async function setup(keys?: { cloudUrl?: string; cloudToken?: string }) {
  const cloud = await fakeCloud();
  const egg = await newEgg(false);
  const app = new App();
  app.services = new Services(egg, { driver: new FakeDriver(), settings, keys: keys ?? { cloudUrl: cloud.url, cloudToken: TOKEN } });
  const server = createServer((_req, res) => res.writeHead(404).end());
  const closeScreens = attachScreenProxy(server, app);
  const port = await listen(server);
  cleanups.push(() => { closeScreens(); server.close(); cloud.close(); return egg.close(); });
  const open = (path: string, options: { origin?: string; host?: string } = {}) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`, { origin: options.origin ?? "http://localhost:5173", headers: options.host ? { host: options.host } : {} });
    const got: Buffer[] = [];
    ws.on("message", (data) => got.push(data as Buffer));
    cleanups.push(() => ws.terminate());
    return { ws, bytes: () => Buffer.concat(got) };
  };
  /** Opens a screen and waits for the server's greeting to come through. */
  const screen = async (path: string) => {
    const page = open(path);
    await until(() => page.bytes().length === version.length);
    return { ...page, cloud: cloud.seen.at(-1)! };
  };
  const refused = (path: string, options: { origin?: string; host?: string } = {}) => new Promise<number>((resolve, reject) => {
    const { ws } = open(path, options);
    ws.on("unexpected-response", (_req, res) => resolve(res.statusCode ?? 0));
    ws.on("open", () => reject(new Error("accepted")));
    ws.on("error", () => undefined);
  });
  return { cloud, screen, refused };
}

/** Sends a session cut at awkward places, so messages straddle WebSocket frames. */
function sendInPieces(ws: WebSocket, parts: Buffer[]): void {
  const all = Buffer.concat(parts);
  for (let at = 0, n = 1; at < all.length; at += n, n = (n % 7) + 1) ws.send(all.subarray(at, at + n));
}

describe("the screen proxy", () => {
  it("carries frames both ways and gives the cloud the token the page never had", async () => {
    const { cloud, screen } = await setup();
    const page = await screen("/api/cloud/h_first/screen?control=1");
    expect(page.bytes()).toEqual(version);
    expect(page.cloud.request.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(page.cloud.request.url).toBe("/h/h_first/screen?control=1");
    page.ws.send(version);
    await until(() => page.cloud.bytes().length === version.length);
    expect(page.cloud.bytes()).toEqual(version);
    const frame = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    page.cloud.socket.send(frame);
    await until(() => page.bytes().length === version.length + frame.length);
    expect(page.bytes().subarray(version.length)).toEqual(frame);

    const watching = await screen("/api/cloud/h_first/screen");
    expect(watching.cloud.request.url).toBe("/h/h_first/screen");
    expect(cloud.seen).toHaveLength(2);
  });

  it("refuses a page from elsewhere, and reaches nothing for it", async () => {
    const { cloud, refused } = await setup();
    expect(await refused("/api/cloud/h_first/screen", { origin: "https://evil.example" })).toBe(403);
    expect(await refused("/api/cloud/h_first/screen?control=1", { origin: "http://localhost.evil.example" })).toBe(403);
    expect(await refused("/api/cloud/h_first/screen", { host: "evil.example" })).toBe(403);
    expect(await refused("/api/elsewhere")).toBe(404);
    expect(cloud.upgrades).toHaveLength(0);
  });

  it("refuses when no cloud is connected, or when the cloud refuses the token", async () => {
    const none = await setup({});
    expect(await none.refused("/api/cloud/h_first/screen")).toBe(503);
    expect(none.cloud.upgrades).toHaveLength(0);
    const wrong = await setup({ cloudToken: "wrong" });
    expect(await wrong.refused("/api/cloud/h_first/screen")).toBe(503);
    const cloud = await fakeCloud();
    cleanups.push(cloud.close);
    const bad = await setup({ cloudUrl: cloud.url, cloudToken: "wrong" });
    expect(await bad.refused("/api/cloud/h_first/screen")).toBe(502);
    // Node's WebSocket asks a second time after a 401. Both are turned away.
    expect(cloud.upgrades.length).toBeGreaterThan(0);
    expect(cloud.seen).toHaveLength(0);
  });

  it("drops keys, pointer and clipboard while watching, and passes them when in control", async () => {
    const { screen } = await setup();
    const watching = await screen("/api/cloud/h_first/screen");
    sendInPieces(watching.ws, session);
    await until(() => watching.cloud.bytes().length >= viewerOnly.length);
    await new Promise((r) => setTimeout(r, 50));
    expect(watching.cloud.bytes()).toEqual(viewerOnly);

    const control = await screen("/api/cloud/h_first/screen?control=1");
    sendInPieces(control.ws, session);
    const everything = Buffer.concat(session);
    await until(() => control.cloud.bytes().length >= everything.length);
    expect(control.cloud.bytes()).toEqual(everything);
  });

  it("ends a watched stream it cannot read rather than pass it on", async () => {
    const { screen } = await setup();
    const page = await screen("/api/cloud/h_first/screen");
    let code = 0;
    page.ws.on("close", (c) => { code = c; });
    page.ws.send(Buffer.concat([version, security, init]));
    page.ws.send(Buffer.from([99, 4, 1, 0, 0, 0, 0, 0, 0x61]));
    await until(() => code !== 0 && page.cloud.closed !== null);
    expect(code).toBe(1008);
    expect(page.cloud.bytes()).toEqual(Buffer.concat([version, security, init]));
  });

  it("closes the other side when either side closes", async () => {
    const { screen } = await setup();
    const first = await screen("/api/cloud/h_first/screen");
    first.ws.close(1000);
    await until(() => first.cloud.closed !== null);
    expect(first.cloud.closed).toBe(1000);

    const second = await screen("/api/cloud/h_first/screen?control=1");
    let code = 0;
    second.ws.on("close", (c) => { code = c; });
    second.cloud.socket.close(4000, "asleep");
    await until(() => code !== 0);
    expect(code).toBe(4000);

    const third = await screen("/api/cloud/h_first/screen");
    third.ws.terminate();
    await until(() => third.cloud.closed !== null);
  });
});

describe("the watch filter", () => {
  it("accepts only a handshake it can follow", () => {
    expect(new WatchFilter().push(Buffer.from("RFB 003.003\n", "latin1"))).toBeNull();
    expect(new WatchFilter().push(Buffer.concat([version, Buffer.from([19])]))).toBeNull();
    const password = Buffer.concat([version, Buffer.from([2]), Buffer.alloc(16, 9), init, key, updateRequest]);
    expect(new WatchFilter().push(password)).toEqual(Buffer.concat([version, Buffer.from([2]), Buffer.alloc(16, 9), init, updateRequest]));
  });
});

describe("the terminal, through the same relay", () => {
  it("passes keystrokes and text both ways untouched, and only the questions a terminal may ask", async () => {
    const { screen } = await setup();
    const page = await screen("/api/cloud/h_first/shell?cols=100&rows=30&do=sign-in&agent=claude&command=evil");
    expect(page.cloud.request.url).toBe("/h/h_first/shell?cols=100&rows=30&do=sign-in&agent=claude");
    expect(page.cloud.request.headers.authorization).toBe(`Bearer ${TOKEN}`);
    const up: { data: string; binary: boolean }[] = [];
    page.cloud.socket.on("message", (data, binary) => up.push({ data: data.toString(), binary }));
    // These bytes are a key press on a screen, where a watcher's are dropped. In a terminal they are the owner's typing.
    page.ws.send(key);
    page.ws.send(JSON.stringify({ type: "resize", cols: 120, rows: 40 }));
    await until(() => up.length === 2);
    expect(up[0]).toEqual({ data: key.toString(), binary: true });
    expect(up[1]).toEqual({ data: '{"type":"resize","cols":120,"rows":40}', binary: false });
    const down: { data: string; binary: boolean }[] = [];
    page.ws.on("message", (data, binary) => down.push({ data: data.toString(), binary }));
    page.cloud.socket.send(Buffer.from("hello\r\n"));
    page.cloud.socket.send('{"type":"exit","code":0}');
    await until(() => down.length === 2);
    expect(down).toEqual([{ data: "hello\r\n", binary: true }, { data: '{"type":"exit","code":0}', binary: false }]);
  });
});
