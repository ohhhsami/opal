import { describe, expect, it } from "vitest";
import { routinesOf, serialise, type SourceAppDetail, type StreamEventBody } from "@egg/schema";
import { appsTool } from "../src/cloud/sources.ts";
import { giveComputer, profileOf, saveRoutine } from "../src/hatchlings/profile.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { eggTools } from "../src/runs/tools.ts";
import { Services } from "../src/services.ts";
import { newEgg, orders } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "live" as const, speaks: false, speakVoice: "", models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "", speak: "" }, sandbox: false };
const settled = async (s: Services) => { while (s.runs.running().length) await Promise.all(s.runs.running().map((r) => s.runs.ended(r.id))); };

const gmail: SourceAppDetail = {
  app: "gmail", name: "Gmail", logo: null, connected: true,
  events: [{ event: "GMAIL_NEW_GMAIL_MESSAGE", name: "New message", fields: [{ key: "labelIds", label: "Label", type: "text", required: false, value: "INBOX" }, { key: "interval", label: "Interval", type: "number", required: false }] }],
};

/** An egg whose Health keeper has a computer, and a stand-in cloud that knows one app, Gmail. */
async function world(options: { key?: boolean; connected?: boolean; cloud?: boolean } = {}) {
  const egg = await newEgg(false);
  const driver = new FakeDriver();
  const cloud = { key: options.key ?? true, connected: options.connected ?? true, triggers: [] as unknown[] };
  const calls: { method: string; path: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit = {}) => {
    const asked = new URL(url).pathname;
    // The source takes an app by its name in any case, as Composio does.
    const path = asked.startsWith("/sources/composio/apps/") ? asked.toLowerCase() : asked;
    calls.push({ method: init.method ?? "GET", path, body: init.body ? JSON.parse(String(init.body)) : null });
    const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
    if (path === "/sources") return json({ sources: [{ source: "composio", connected: cloud.key, shown: cloud.key ? "Composio" : null, deliveries: 3, triggers: cloud.triggers }] });
    if (path.startsWith("/sources/composio/apps") && !cloud.key) return json({ error: "Add the key first" }, 400);
    if (path === "/sources/composio/apps") return json({ apps: [{ app: "gmail", name: "Gmail", logo: null }] });
    if (path === "/sources/composio/apps/gmail") return json({ ...gmail, connected: cloud.connected });
    if (path === "/sources/composio/apps/gmail/link") return json({ url: "https://connect.composio.dev/link/ln_1" });
    if (path.startsWith("/sources/composio/apps/")) return json({ error: "No such app" }, 400);
    return json({ ok: true });
  }) as unknown as typeof fetch;
  const s = new Services(egg, { driver, settings, keys: options.cloud === false ? {} : { cloudUrl: "https://cloud.test", cloudToken: "tok-1" }, fetcher });
  await egg.store.userEdit([
    { path: "egg.json", content: serialise({ ...egg.definition.egg, modules: [{ id: "health", name: "Health", icon: "heart" }] }) },
    { path: "collections/c_weigh.json", content: serialise({ ...orders, id: "c_weigh", name: "Weight", module: "health" }) },
  ], "Health");
  await egg.store.flush();
  await new Promise((r) => setTimeout(r, 20));
  driver.script({ say: "Hello." });
  await s.proposals.decide(s.proposals.list("waiting").find((p) => p.kind === "bus")!.id, true);
  await settled(s);
  const h = () => egg.definition.hatchlings.h_health!;
  const events: StreamEventBody[] = [];
  egg.stream.subscribe(({ seq: _seq, at: _at, ...ev }) => void events.push(ev as StreamEventBody));
  const tool = (name: string, by = h()) => eggTools(s, { id: "run_1", hatchling: by, tree: null }).find((t) => t.name === name)!;
  return { egg, s, cloud, calls, events, h, tool };
}

const mail = { kind: "app" as const, app: "GMAIL", event: "gmail_new_gmail_message", settings: { labelIds: "STARRED", interval: "5", stray: "x" } };

describe("an app event as what starts a routine", () => {
  it("needs the hatchling's computer in the cloud", async () => {
    const w = await world({ cloud: false });
    await expect(saveRoutine(w.s, w.h(), { name: "Mail", do: "File new mail", when: [mail] })).rejects.toThrow("An app event needs its computer in the cloud");
    expect(w.calls).toEqual([]);
  });

  it("is checked with its source, which names it, and keeps only the event's own settings, each as its type", async () => {
    const w = await world();
    await giveComputer(w.s, w.h());
    await saveRoutine(w.s, w.h(), { name: "Mail", do: "File new mail", when: [mail] });
    const r = routinesOf(w.h()).find((x) => x.name === "Mail")!;
    expect(r.when).toEqual([{ id: r.when[0]!.id, kind: "app", source: "composio", app: "gmail", event: "GMAIL_NEW_GMAIL_MESSAGE", name: "Gmail: New message", settings: { labelIds: "STARRED", interval: 5 } }]);
    // Its file goes to its cloud half, which keeps the source in step. Nothing secret is in it.
    const sent = w.calls.filter((c) => c.path === "/h/h_health/provision").at(-1)!.body.hatchling;
    expect(sent.routines.find((x: { name: string }) => x.name === "Mail").when[0]).toMatchObject({ kind: "app", event: "GMAIL_NEW_GMAIL_MESSAGE" });
    expect(JSON.stringify(sent)).not.toMatch(/ti_|ca_|ak_/);
  });

  it("is refused when the app has no such event, or a setting is not what it should be", async () => {
    const w = await world();
    await giveComputer(w.s, w.h());
    await expect(saveRoutine(w.s, w.h(), { name: "Mail", do: "x", when: [{ ...mail, event: "GMAIL_NOTHING" }] })).rejects.toThrow("Gmail has no event GMAIL_NOTHING. It has: GMAIL_NEW_GMAIL_MESSAGE");
    await expect(saveRoutine(w.s, w.h(), { name: "Mail", do: "x", when: [{ ...mail, settings: { interval: "often" } }] })).rejects.toThrow("Interval is a number");
    await expect(saveRoutine(w.s, w.h(), { name: "Mail", do: "x", when: [{ ...mail, app: "nothing" }] })).rejects.toThrow("No such app");
  });

  it("keeps its id and asks the cloud nothing when the routine is only paused", async () => {
    const w = await world();
    await giveComputer(w.s, w.h());
    await saveRoutine(w.s, w.h(), { name: "Mail", do: "File new mail", when: [mail] });
    const r = routinesOf(w.h()).find((x) => x.name === "Mail")!;
    const t = r.when[0]!;
    w.calls.length = 0;
    await saveRoutine(w.s, w.h(), { id: r.id, name: "Mail", do: "File new mail", paused: true, when: [t as never] });
    expect(w.calls.some((c) => c.path.startsWith("/sources"))).toBe(false);
    expect(routinesOf(w.h()).find((x) => x.id === r.id)).toMatchObject({ paused: true, when: [t] });
  });

  it("shows on the routine's card where it stands at its source", async () => {
    const w = await world();
    await giveComputer(w.s, w.h());
    await saveRoutine(w.s, w.h(), { name: "Mail", do: "File new mail", when: [mail] });
    const id = routinesOf(w.h()).find((x) => x.name === "Mail")!.when[0]!.id;
    w.cloud.triggers = [{ hatchling: "h_health", trigger: id, app: "gmail", state: "no-account", note: null }, { hatchling: "h_other", trigger: "w_x", app: "gmail", state: "on", note: null }];
    const view = (await profileOf(w.s, w.h())).routines.find((r) => r.name === "Mail")!.when[0]!;
    expect(view).toEqual({ id, kind: "app", text: "Gmail: New message", url: null, state: "no-account", app: { source: "composio", app: "gmail", event: "GMAIL_NEW_GMAIL_MESSAGE", name: "Gmail: New message", settings: { labelIds: "STARRED", interval: 5 } } });
  });
});

describe("a hatchling setting up an app event", () => {
  it("looks up apps and an app's events with their settings", async () => {
    const w = await world();
    const apps = appsTool(w.s);
    expect(await apps.handler({ search: "mail" })).toBe("Gmail (gmail)");
    expect(await apps.handler({ app: "gmail" })).toBe("Gmail (gmail), connected.\nGMAIL_NEW_GMAIL_MESSAGE (New message) {labelIds?: text = \"INBOX\", interval?: number}");
  });

  it("saves the routine when the app is not connected, and the owner is shown where to connect it", async () => {
    const w = await world({ connected: false });
    await giveComputer(w.s, w.h());
    const said = await w.tool("routine").handler({ name: "Mail", do: "File new mail", when: [{ kind: "app", app: "gmail", event: "GMAIL_NEW_GMAIL_MESSAGE" }] });
    expect(said).toMatch(/^Saved r_\w+: Gmail: New message\. Gmail is not connected yet: the user now sees Connect on this routine\./);
    expect(routinesOf(w.h()).some((r) => r.name === "Mail")).toBe(true);
    expect(w.events).toContainEqual({ type: "connect-app", hatchling: "h_health", source: "composio", app: "gmail", name: "Gmail" });
  });

  it("asks for nothing when the app is connected", async () => {
    const w = await world();
    await giveComputer(w.s, w.h());
    const said = await w.tool("routine").handler({ name: "Mail", do: "File new mail", when: [{ kind: "app", app: "gmail", event: "GMAIL_NEW_GMAIL_MESSAGE" }] });
    expect(said).toMatch(/^Saved r_\w+: Gmail: New message\.$/);
    expect(w.events.some((e) => e.type === "connect-app")).toBe(false);
  });

  it("is told the owner adds the key when there is none", async () => {
    const w = await world({ key: false });
    await giveComputer(w.s, w.h());
    expect(await appsTool(w.s).handler({ app: "gmail" })).toBe("No Composio key yet. Tell the user to add one in Settings, Apps. Only they can.");
    expect(await w.tool("routine").handler({ name: "Mail", do: "File new mail", when: [{ kind: "app", app: "gmail", event: "GMAIL_NEW_GMAIL_MESSAGE" }] })).toBe("Not saved: Add the Composio key in Settings, Apps, first");
  });
});

describe("the key", () => {
  it("goes to the worker once and is kept nowhere on this Mac", async () => {
    const w = await world({ key: false });
    w.cloud.key = true;
    const status = await w.s.sources.connect("composio", { key: "ak_test_0123456789abcdef" });
    expect(w.calls.find((c) => c.method === "PUT" && c.path === "/sources/composio")!.body).toEqual({ fields: { key: "ak_test_0123456789abcdef" } });
    expect(status).toMatchObject({ cloud: true, sources: [{ source: "composio", connected: true, deliveries: 3 }] });
    expect(JSON.stringify(w.s.keys)).not.toContain("ak_test");
    expect(JSON.stringify(w.s.settings)).not.toContain("ak_test");
  });

  it("gives the app's sign-in address for the owner's browser", async () => {
    const w = await world({ connected: false });
    expect(await w.s.sources.link("composio", "gmail")).toBe("https://connect.composio.dev/link/ln_1");
  });
});
