import { describe, expect, it } from "vitest";
import { plain } from "../src/cloud/phone.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const base = { egg: "Test", agent: "fake" as const, ears: "live" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };

/** An egg with a stand-in cloud. `take` is what the worker answers when the local half asks for a message. */
async function world(phone: { on: boolean; reads: string[] } | undefined, take: unknown = { ok: true, text: "what is open?" }, say = "Two orders are open.") {
  const egg = await newEgg();
  const calls: { method: string; path: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push({ method: init.method ?? "GET", path, body: init.body ? JSON.parse(String(init.body)) : null });
    const body = path.includes("/take/") ? take : path.endsWith("/inbox") ? { items: [], cursor: 0 } : { ok: true, providers: [], approvals: [] };
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const driver = new FakeDriver([{ say }]);
  const s = new Services(egg, { driver, settings: { ...base, ...(phone ? { phone } : {}) }, keys: { cloudUrl: "https://cloud.test", cloudToken: "t" }, fetcher });
  return { egg, s, calls, driver };
}

describe("Opal's cloud half", () => {
  it("does not exist until a channel is connected", async () => {
    const { s } = await world(undefined);
    expect(s.phone.half()).toBeNull();
    expect(s.cloud.halves()).toEqual([]);
    expect((await world({ on: false, reads: ["c_orders"] })).s.phone.half()).toBeNull();
  });

  it("is the same hatchling, seeing only the collections the owner ticked", async () => {
    const { s } = await world({ on: true, reads: ["c_orders", "c_gone"] });
    const half = s.phone.half()!;
    expect(half).toMatchObject({ id: "h_first", kind: "first", runs: "cloud+local", scope: { read: ["c_orders"], write: ["c_orders"], internet: true } });
    expect(s.egg.definition.hatchlings.h_first!.runs).toBe("local");
    expect(s.cloud.halves().map((h) => h.id)).toEqual(["h_first"]);
  });

  it("is told the shape of the whole app, and the records of ticked collections only", async () => {
    const none = await world({ on: true, reads: [] });
    const bare = none.s.cloud.digest(none.s.phone.half()!);
    expect(Object.keys(bare.definition)).toEqual(["collections/c_orders.json"]);
    expect(bare.extract).toEqual({});
    const ticked = await world({ on: true, reads: ["c_orders"] });
    expect(Object.keys(ticked.s.cloud.digest(ticked.s.phone.half()!).extract)).toEqual(["c_orders"]);
  });

  it("is provisioned and pulled with the others", async () => {
    const { s, calls } = await world({ on: true, reads: [] });
    await s.cloud.sync();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["POST /h/h_first/provision", "PUT /h/h_first/digest"]);
    expect(calls[0]!.body.hatchling).toMatchObject({ id: "h_first", runs: "cloud+local", scope: { read: [] } });
    calls.length = 0;
    await s.cloud.pullAll();
    expect(calls.map((c) => c.path)).toContain("/h/h_first/inbox");
  });
});

describe("a message while Egg is running", () => {
  it("is taken, answered by Opal itself, and the reply sent to the chat", async () => {
    const { s, calls, driver, egg } = await world({ on: true, reads: [] });
    const bubbles: string[] = [];
    egg.stream.subscribe((ev) => { if (ev.type === "bubble") bubbles.push(`${ev.bubble.who} via ${ev.bubble.channel}: ${ev.bubble.text}`); });
    await s.phone.nudged({ type: "chat", channel: "telegram", id: "msg_abc" });
    expect(calls[0]).toMatchObject({ method: "POST", path: "/channels/telegram/take/msg_abc" });
    expect(driver.prompts[0]).toContain("what is open?");
    expect(driver.prompts[0]).toContain("from their phone");
    expect(calls.at(-1)).toEqual({ method: "POST", path: "/channels/telegram/say", body: { text: "Two orders are open.", reply: true, request: "msg_abc" } });
    // The Mac shows the same exchange.
    expect(bubbles).toEqual(["user via telegram: what is open?", "hatchling via telegram: Two orders are open."]);
  });

  it("tells Opal a voice note's answer is read aloud", async () => {
    const { s, driver } = await world({ on: true, reads: [] }, { ok: true, text: "what is open?", spoken: true });
    await s.phone.nudged({ type: "chat", channel: "telegram", id: "msg_abc" });
    expect(driver.prompts[0]).toContain("read aloud");
    const typed = await world({ on: true, reads: [] });
    await typed.s.phone.nudged({ type: "chat", channel: "telegram", id: "msg_abc" });
    expect(typed.driver.prompts[0]).not.toContain("read aloud");
  });

  it("does nothing when the cloud half already has the message", async () => {
    const { s, calls, driver } = await world({ on: true, reads: [] }, { ok: false });
    await s.phone.nudged({ type: "chat", channel: "telegram", id: "msg_late" });
    expect(calls).toHaveLength(1);
    expect(driver.prompts).toEqual([]);
  });

  it("sends the words only, never a canvas block", async () => {
    const { s, calls } = await world({ on: true, reads: [] }, undefined, 'Here it is.\n<canvas>{"kind":"note","content":{"text":"x"}}</canvas>');
    await s.phone.nudged({ type: "chat", channel: "telegram", id: "msg_abc" });
    expect(calls.at(-1)!.body).toEqual({ text: "Here it is.", reply: true, request: "msg_abc" });
    expect(plain("A\n```js\ncode\n```\nB")).toBe("A\n \nB");
    expect(plain("<canvas>only a card</canvas>")).toBe("");
  });
});

describe("a nudge about an inbox", () => {
  it("pulls that hatchling at once, with the cloud half's scope for Opal", async () => {
    const { s, calls } = await world({ on: true, reads: [] });
    await s.phone.nudged({ type: "inbox", hatchling: "h_first", seq: 3 });
    expect(calls.map((c) => c.path)).toEqual(["/h/h_first/inbox"]);
    calls.length = 0;
    // A hatchling with no cloud half is not asked about.
    await s.phone.nudged({ type: "inbox", hatchling: "h_unknown", seq: 1 });
    expect(calls).toEqual([]);
  });
});

describe("several channels", () => {
  it("hands what was typed to the worker for that channel, and shows where each platform must call", async () => {
    const { s, calls } = await world(undefined);
    const status = await s.phone.connect("slack", { token: "xoxb-1", secret: "abc" });
    expect(calls[0]).toEqual({ method: "PUT", path: "/channels/slack", body: { fields: { token: "xoxb-1", secret: "abc" } } });
    expect(calls.some((c) => c.method === "POST" && c.path === "/channels/slack/pair")).toBe(true);
    expect(status.cloud).toBe(true);
  });

  it("keeps the cloud half for as long as any channel is connected", async () => {
    const { s } = await world({ on: true, reads: [] });
    const channels = [{ channel: "telegram", bot: null }, { channel: "sms", bot: "+15550100" }];
    s.cloud.call = (async () => ({ channels })) as never;
    expect((await s.phone.status()).channels[1]).toMatchObject({ channel: "sms", hook: "https://cloud.test/channel/sms" });
    expect(s.phone.on).toBe(true);
    channels[1]!.bot = null;
    await s.phone.status();
    expect(s.phone.on).toBe(false);
  });
});

