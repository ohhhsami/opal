// This Mac's phones (plan/57-phone-app.md), end to end: the daemon's side against the worker's room logic on a local
// server, and a reference phone doing what the phone app will do.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { idOf, pairNumber, readPairLink } from "@egg/schema/mobile";
import { openPush } from "@egg/schema/mobile-seal";
import { Mobile } from "../src/mobile/mobile.ts";
import { choicesFor } from "../src/mobile/pairing.ts";
import { localRoom, TestPhone, wait } from "./mobile-phone.ts";

const closers: (() => void)[] = [];
afterEach(() => { for (const close of closers.splice(0)) close(); });

async function world() {
  const room = await localRoom();
  const asked: string[] = [];
  const opal = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => { asked.push(`${req.method} ${req.url} ${body}`.trim()); res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ path: req.url })); });
  });
  const port = await new Promise<number>((ok) => opal.listen(0, "127.0.0.1", () => ok((opal.address() as AddressInfo).port)));
  const dir = mkdtempSync(join(tmpdir(), "egg-mobile-"));
  const mobile = new Mobile({ dir, network: () => room.url, base: () => `http://127.0.0.1:${port}` });
  closers.push(() => { mobile.stop(); room.stop(); opal.close(); rmSync(dir, { recursive: true, force: true }); });
  return { room, mobile, asked, dir };
}

/** A phone added the whole way: QR, the number pressed right. */
async function added(w: Awaited<ReturnType<typeof world>>, name = "Test phone") {
  const view = await w.mobile.pair();
  await wait(() => w.mobile.socket.open);
  const phone = await new TestPhone().make();
  const read = readPairLink(view.link)!;
  const { pair, status } = await phone.scan(view.link, name);
  expect(status).toBe(202);
  await wait(() => w.mobile.view().then((v) => v.pairing?.asking));
  const asking = await w.mobile.view();
  const number = await pairNumber(read.hostKey, phone.pub, read.code);
  expect(asking.pairing!.asking!.choices).toContain(number);
  expect(await w.mobile.press(number)).toBe(true);
  await wait(async () => (await phone.paired(pair)) === "admitted");
  return phone;
}

describe("the host key", () => {
  it("is made once, kept owner-only, and names the room", async () => {
    const w = await world();
    const host = await w.mobile.store.host();
    expect(statSync(join(w.dir, "mobile.json")).mode & 0o777).toBe(0o600);
    const again = new Mobile({ dir: w.dir, network: () => w.room.url, base: () => null });
    expect((await again.store.host()).pub).toBe(host.pub);
    expect(host.mac).toBe(await idOf(host.pub));
    expect(await w.mobile.socket.room()).toBe(`${w.room.url}/m/${host.mac}`);
  });

  it("opens no socket and makes nothing while no phone is paired", async () => {
    const w = await world();
    w.mobile.start();
    expect(w.mobile.socket.open).toBe(false);
    expect((await w.mobile.view()).room).toBeNull();
  });
});

describe("pairing", () => {
  it("three different numbers, one of them right", () => {
    for (let i = 0; i < 50; i++) {
      const choices = choicesFor(42);
      expect(new Set(choices).size).toBe(3);
      expect(choices).toContain(42);
      expect(choices.every((n) => n >= 10 && n <= 99)).toBe(true);
    }
  });

  it("adds a phone when the owner presses the number the phone shows", async () => {
    const w = await world();
    const phone = await added(w);
    const view = await w.mobile.view();
    expect(view.phones).toEqual([expect.objectContaining({ id: phone.device, name: "Test phone" })]);
    expect(view.pairing).toBeNull();
    expect(await phone.ticket()).toBeTruthy();
  });

  it("a wrong press refuses that phone and ends the code", async () => {
    const w = await world();
    const view = await w.mobile.pair();
    await wait(() => w.mobile.socket.open);
    const phone = await new TestPhone().make();
    const read = readPairLink(view.link)!;
    const { pair } = await phone.scan(view.link);
    await wait(() => w.mobile.view().then((v) => v.pairing?.asking));
    const right = await pairNumber(read.hostKey, phone.pub, read.code);
    const wrong = (await w.mobile.view()).pairing!.asking!.choices.find((n) => n !== right)!;
    expect(await w.mobile.press(wrong)).toBe(false);
    expect(await wait(async () => (await phone.paired(pair)) === "refused" ? "refused" : null)).toBe("refused");
    expect((await w.mobile.view()).phones).toEqual([]);
    const late = await new TestPhone().make();
    expect((await late.scan(view.link)).status).toBe(404);
  });
});

describe("the sealed channel", () => {
  it("opens with signed keys, gives the push key, and asks Opal on this Mac", async () => {
    const w = await world();
    const phone = await added(w);
    expect(await phone.connect()).toBe(true);
    expect(phone.push).toBe(w.mobile.store.phone(phone.device)!.push);
    const res = await phone.ask("GET", "/api/hello?x=1");
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ path: "/api/hello?x=1" });
    await phone.ask("POST", "/api/talk", JSON.stringify({ text: "hi" }));
    expect(w.asked).toContain('POST /api/talk {"text":"hi"}');
  });

  it("refuses what a private link refuses, and adding phones", async () => {
    const w = await world();
    const phone = await added(w);
    await phone.connect();
    for (const path of ["/api/wallet", "/api/keys", "/api/phones/pair", "/api/%70hones"]) expect((await phone.ask("POST", path)).status).toBe(403);
    expect(w.asked).toEqual([]);
  });

  it("drops a replayed frame", async () => {
    const w = await world();
    const phone = await added(w);
    await phone.connect();
    await phone.ask("GET", "/api/once");
    phone.socket!.send(phone.lastFrame);
    await phone.ask("GET", "/api/twice");
    expect(w.asked).toEqual(["GET /api/once", "GET /api/twice"]);
  });

  it("refuses a hand signed by another key", async () => {
    const w = await world();
    const phone = await added(w);
    expect(await phone.connect(true)).toBe(false);
    expect(phone.clear[0]).toEqual({ t: "no" });
  });
});

describe("pushes", () => {
  it("are sealed for one phone and kept by the room until it asks", async () => {
    const w = await world();
    const phone = await added(w);
    await phone.connect();
    expect(await w.mobile.push({ kind: "done", title: "Prices checked" })).toBe(1);
    const mac = (await w.mobile.store.host()).mac;
    const blobs = await wait(async () => { const got = await phone.inbox(); return got.length ? got : null; });
    expect(await openPush(phone.push, mac, phone.device, blobs[0]!)).toMatchObject({ kind: "done", title: "Prices checked" });
    expect(await openPush(phone.push, mac, "another_device_id_1234", blobs[0]!)).toBeNull();
  });
});

describe("forgetting a phone", () => {
  it("ends its tickets at once", async () => {
    const w = await world();
    const phone = await added(w);
    expect(w.mobile.forget(phone.device)).toBe(true);
    await wait(async () => ((await phone.ticket()) === null ? "gone" : null));
    expect((await w.mobile.view()).phones).toEqual([]);
  });
});
