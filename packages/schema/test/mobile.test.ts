// The phone app's shared pieces (plan/57-phone-app.md): base64url, ids, the pairing number and link, the sealed
// channel's counters, and sealed pushes.
import { describe, expect, it } from "vitest";
import { b64u, idOf, pairLink, pairNumber, readPairLink, unb64u } from "../src/mobile.ts";
import { channelKeys, isDeviceKey, newDeviceKey, newExchange, newHostKey, Opener, Sealer, openPush, sealPush, signText, verifyDevice, verifyHost } from "../src/mobile-seal.ts";

describe("base64url and ids", () => {
  it("round-trips any bytes, and refuses other text", () => {
    const bytes = crypto.getRandomValues(new Uint8Array(65_001));
    expect(unb64u(b64u(bytes))).toEqual(bytes);
    expect(() => unb64u("a+b/")).toThrow();
  });
  it("an id is 22 characters from the key", async () => {
    const { pub } = await newHostKey();
    expect(await idOf(pub)).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(await idOf(pub)).toBe(await idOf(pub));
  });
});

describe("pairing", () => {
  it("the number is 10 to 99, the same on both ends, and changes with any part", async () => {
    const host = (await newHostKey()).pub, phone = (await newDeviceKey()).pub;
    const n = await pairNumber(host, phone, "code");
    expect(n).toBeGreaterThanOrEqual(10);
    expect(n).toBeLessThanOrEqual(99);
    expect(await pairNumber(host, phone, "code")).toBe(n);
    const others = await Promise.all(["a", "b", "c", "d", "e"].map((c) => pairNumber(host, phone, c)));
    expect(others.some((o) => o !== n)).toBe(true);
  });
  it("the QR link reads back, and only for https or this machine", () => {
    const link = pairLink("https://net.example/m/abc", "KEY", "CODE");
    expect(readPairLink(link)).toEqual({ room: "https://net.example/m/abc", hostKey: "KEY", code: "CODE" });
    expect(readPairLink(pairLink("http://evil.example/m/abc", "K", "C"))).toBeNull();
    expect(readPairLink("https://net.example")).toBeNull();
  });
});

describe("signatures", () => {
  it("host and device keys sign; other keys and texts do not check", async () => {
    const host = await newHostKey(), phone = await newDeviceKey(), other = await newDeviceKey();
    expect(await verifyHost(host.pub, "t", await signText(host.key, "t"))).toBe(true);
    expect(await verifyHost(host.pub, "u", await signText(host.key, "t"))).toBe(false);
    expect(await verifyDevice(phone.pub, "t", await signText(phone.key, "t"))).toBe(true);
    expect(await verifyDevice(phone.pub, "t", await signText(other.key, "t"))).toBe(false);
    expect(await verifyDevice("junk", "t", "junk")).toBe(false);
    expect(await isDeviceKey(phone.pub)).toBe(true);
    expect(await isDeviceKey(host.pub)).toBe(false);
  });
});

describe("the sealed channel", () => {
  it("each way opens only its own frames, in order, once", async () => {
    const a = await newExchange(), b = await newExchange();
    const nonce = b64u(crypto.getRandomValues(new Uint8Array(16)));
    const phone = await channelKeys(a.key, b.pub, nonce), mac = await channelKeys(b.key, a.pub, nonce);
    const seal = new Sealer(phone.p2m), open = new Opener(mac.p2m), wrongWay = new Opener(mac.m2p);
    const one = await seal.seal({ n: 1 }), two = await seal.seal({ n: 2 });
    expect(await wrongWay.open(one)).toBeNull();
    expect(await open.open(one)).toEqual({ n: 1 });
    expect(await open.open(one)).toBeNull();
    expect(await open.open(two)).toEqual({ n: 2 });
    const three = unb64u(await seal.seal({ n: 3 }));
    three[three.length - 1]! ^= 1;
    expect(await open.open(b64u(three))).toBeNull();
  });
});

describe("pushes", () => {
  it("open only with that phone's key, for that Mac and that phone", async () => {
    const key = b64u(crypto.getRandomValues(new Uint8Array(32))), other = b64u(crypto.getRandomValues(new Uint8Array(32)));
    const blob = await sealPush(key, "mac", "phone", { kind: "asks", title: "A yes is waiting", at: 1 });
    expect(await openPush(key, "mac", "phone", blob)).toEqual({ kind: "asks", title: "A yes is waiting", at: 1 });
    expect(await openPush(other, "mac", "phone", blob)).toBeNull();
    expect(await openPush(key, "mac", "another", blob)).toBeNull();
  });
});
