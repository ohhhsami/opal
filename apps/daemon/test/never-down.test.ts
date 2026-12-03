// Nothing asked of the daemon, and nothing that goes missing under it, may stop it.
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { type AddressInfo, connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { App } from "../src/app.ts";
import { sendFile } from "../src/http/send.ts";
import { keepRunning } from "../src/keep-running.ts";
import { startDaemon } from "../src/main.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const tmp = mkdtempSync(join(tmpdir(), "egg-never-down-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const freePort = () => new Promise<number>((resolve) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const { port } = s.address() as AddressInfo; s.close(() => resolve(port)); }); });

/** One request exactly as written: `fetch` would tidy the address first. */
const ask = (port: number, head: string) => new Promise<string>((resolve, reject) => {
  const socket = connect(port, "127.0.0.1", () => socket.write(`${head}\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`));
  let got = "";
  socket.on("data", (d) => { got += d.toString(); });
  socket.on("close", () => resolve(got.split("\r\n")[0] ?? ""));
  socket.on("error", reject);
  socket.setTimeout(5000, () => { socket.destroy(); resolve("no answer"); });
});

describe("the daemon and what is asked of it", () => {
  it("answers an address it cannot read, and goes on answering", async () => {
    // No egg is opened: only the server is under test.
    const app = Object.assign(new App(), { boot: async () => undefined });
    const daemon = await startDaemon({ app, port: await freePort() });
    try {
      expect(await ask(daemon.port, "GET // HTTP/1.1")).toContain("400");
      expect(await ask(daemon.port, "GET /%E0%A4%A HTTP/1.1")).toContain("400");
      expect(await ask(daemon.port, "GET /api/files/%E0%A4%A HTTP/1.1")).toContain("400");
      // An upgrade nobody can read is dropped; the daemon is still there after it.
      await ask(daemon.port, "GET // HTTP/1.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13");
      // One for an address nobody serves is closed at once, not held open.
      expect(await ask(daemon.port, "GET /nothing HTTP/1.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13")).toBe("");
      expect(await ask(daemon.port, "GET /api/build HTTP/1.1")).toContain("200");
    } finally { await daemon.close(); }
  });

  it("says so when its port is taken", async () => {
    const taken = createServer();
    const port = await new Promise<number>((r) => taken.listen(0, "127.0.0.1", () => r((taken.address() as AddressInfo).port)));
    const app = Object.assign(new App(), { boot: async () => undefined });
    await expect(startDaemon({ app, port })).rejects.toMatchObject({ code: "EADDRINUSE" });
    taken.close();
  });

  it("ends the answer, not itself, when a file is gone by the time it is sent", async () => {
    const server = createServer((_req, res) => { res.writeHead(200); sendFile(join(tmp, "gone.bin"), res); });
    const port = await new Promise<number>((r) => server.listen(0, "127.0.0.1", () => r((server.address() as AddressInfo).port)));
    await expect(fetch(`http://127.0.0.1:${port}/`).then((r) => r.arrayBuffer())).rejects.toThrow();
    server.close();
  });
});

describe("the last line of defence", () => {
  it("writes down what nothing caught and keeps going", () => {
    const proc = new EventEmitter();
    const said: string[] = [];
    let gaveUp = 0;
    const file = join(tmp, "trouble.log");
    keepRunning(file, { proc, say: (l) => said.push(l), giveUp: () => { gaveUp++; }, limit: 3 });
    proc.emit("uncaughtException", new Error("write EPIPE"));
    proc.emit("unhandledRejection", "no such session");
    expect(said).toHaveLength(2);
    expect(readFileSync(file, "utf8")).toContain("write EPIPE");
    expect(readFileSync(file, "utf8")).toContain("no such session");
    expect(gaveUp).toBe(0);
  });

  it("stops a daemon that fails over and over", () => {
    const proc = new EventEmitter();
    let gaveUp = 0;
    keepRunning(join(tmp, "loop.log"), { proc, say: () => undefined, giveUp: () => { gaveUp++; }, limit: 3 });
    for (let i = 0; i < 4; i++) proc.emit("uncaughtException", new Error("again"));
    expect(gaveUp).toBe(1);
  });
});

describe("the event stream, opened again by the browser", () => {
  it("goes on from the last event the page saw, not from where the page began", async () => {
    const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, speaks: false, speakVoice: "", models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "", speak: "" }, sandbox: false };
    const services = new Services(await newEgg(), { driver: new FakeDriver(), settings, keys: {} });
    const app = Object.assign(new App(), { boot: async () => undefined, services });
    const daemon = await startDaemon({ app, port: await freePort() });
    try {
      const began = services.egg.stream.head;
      for (const text of ["one", "two", "three"]) services.egg.stream.emit({ type: "toast", text } as never);
      const seen = services.egg.stream.head - 1;
      const got = await new Promise<string>((resolve, reject) => {
        const socket = connect(daemon.port, "127.0.0.1", () => socket.write(`GET /api/events?since=${began} HTTP/1.1\r\nHost: 127.0.0.1:${daemon.port}\r\nLast-Event-ID: ${seen}\r\n\r\n`));
        let text = "";
        socket.on("data", (d) => { text += d.toString(); });
        socket.on("error", reject);
        setTimeout(() => { socket.destroy(); resolve(text); }, 300);
      });
      expect(got).toContain('"text":"three"');
      expect(got).not.toContain('"text":"one"');
      expect(got).not.toContain('"text":"two"');
    } finally { await daemon.close(); }
  });
});
