import { type CatalogEntry, type ConnectionShown } from "@egg/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSettings } from "../src/config.ts";
import { editPriorities } from "../src/personal/profile.ts";
import { setupContext } from "../src/runs/setup-offer.ts";
import { eggTools } from "../src/runs/tools.ts";
import { Services } from "../src/services.ts";
import { first, newEgg } from "./fixture.ts";

let service: Services | undefined;
afterEach(async () => { if (service) { await service.stop(); await service.egg.close(); service = undefined; } });

async function chat() {
  const s = service = new Services(await newEgg(false), { settings: { ...loadSettings(), agent: "fake" }, keys: {} });
  const thread = s.stage.thread;
  const tools = (origin = "chat") => eggTools(s, { id: "setup-turn", hatchling: first(s.egg), tree: null, thread, origin });
  const current = tools();
  const offer = current.find(t => t.name === "offer_setup")!;
  return { s, tools, current, check: (kind: string, name?: string) => offer.handler({ kind, name }),
    read: current.find(t => t.name === "read_app")!, guides: () => s.stage.history(thread).filter(b => b.setupGuide) };
}

const listing: CatalogEntry = { slug: "notion", name: "Notion", kind: "link", category: "notes" };
function worker(s: Services, catalog: CatalogEntry[] = [listing], connections: ConnectionShown[] = []) {
  s.keys.cloudUrl = "https://cloud.test";
  s.keys.cloudToken = "stand-in";
  return vi.spyOn(s.reach, "call").mockImplementation(async (_method, path) => {
    if (path.startsWith("/catalog?")) return { apps: catalog };
    if (path === "/connections") return { connections };
    if (path === "/sources") return { sources: [{ source: "composio", connected: false, deliveries: 0, shown: null, triggers: [] }] };
    throw new Error("Unexpected request: " + path);
  });
}

describe("setup offered in the owner's conversation", () => {
  it("offers a catalog app once, using its own sign-in path, and includes priorities only in owner turns", async () => {
    const { s, tools, current, check, guides } = await chat();
    const remote = worker(s);
    editPriorities(s.egg.db, 0, { op: "save", label: "Client notes" });
    expect(setupContext(s, current)).toContain('["Client notes"]');
    expect(setupContext(s, tools("schedule"))).toBe("");
    expect(tools("schedule").some(t => t.name === "offer_setup")).toBe(false);
    expect(await check("app", "Notion")).toContain("Offered setup");
    expect(await check("app", "Notion")).toContain("already in this turn");
    expect(guides()).toHaveLength(1);
    expect(guides()[0].setupGuide).toEqual({ target: { kind: "app", name: "Notion" }, steps: ["In Apps, select Notion, choose Connect and finish signing in."] });
    expect(remote.mock.calls.every(([method]) => method === "GET")).toBe(true);
  });

  it("uses a configured app and offers nothing when the connection cannot be verified", async () => {
    const { s, check, guides } = await chat();
    const remote = worker(s, [], [{ name: "Notion", slug: "notion", state: "on", how: "link", at: "now" }]);
    expect(await check("app", "notion")).toContain("already connected");
    remote.mockRejectedValue(new Error("offline"));
    expect(await check("app", "notion")).toContain("Could not verify");
    expect(guides()).toHaveLength(0);
  });

  it("offers discovery for an app outside the native catalog when Composio is unconfigured", async () => {
    const { s, check, guides } = await chat();
    worker(s, []);
    expect(await check("app", "Slack")).toContain("Offered setup");
    expect(guides()[0].setupGuide?.steps.join(" ")).toContain("search for Slack");
    expect(guides()[0].text).toBe("Find a connection for Slack?");
  });

  it("offers browser sign-in on a direct Gmail lookup without a connected app", async () => {
    const { s, read, guides } = await chat();
    const remote = worker(s, []);
    vi.spyOn(s.sources, "actions").mockRejectedValue(new Error("No connected app"));
    vi.spyOn(s.logins, "view").mockResolvedValue({ cloud: true, open: null, failed: null, logins: [] });
    expect(await read.handler({ app: "gmail", search: "fetch emails" })).toContain("Offered setup");
    expect(guides()[0].setupGuide).toEqual({
      target: { kind: "app", name: "mail.google.com" },
      steps: ["In Apps, search for mail.google.com and choose Sign in. After signing in, return to Opal and select “I’ve already signed in”."],
    });
    expect(remote).not.toHaveBeenCalled();
  });

  it("uses a saved browser login without checking the app provider", async () => {
    const { s, check, guides } = await chat();
    const remote = worker(s, []);
    vi.spyOn(s.logins, "view").mockResolvedValue({ cloud: true, open: null, failed: null, logins: [
      { site: "drive.google.com", domains: ["google.com"], at: "2026-12-15T00:00:00.000Z" },
    ] });
    expect(await check("app", "Google Drive")).toContain("Use site_open for drive.google.com");
    expect(remote).not.toHaveBeenCalled();
    expect(guides()).toHaveLength(0);
  });

  it("offers Opal sign-in for websites, then sends the signed-in owner directly to Apps", async () => {
    const { s, check, guides } = await chat();
    s.keys.networkUrl = "https://shared.test";
    await check("app", "Amazon");
    expect(guides()[0].setupGuide?.target).toEqual({ kind: "account" });
    s.keys.networkAccount = { id: "a_1", name: "Ana" };
    s.keys.networkToken = "session";
    const { siteSetup } = await import("../src/runs/setup-app.ts");
    expect(await siteSetup(s, "Amazon")).toMatchObject({ target: { kind: "app", name: "amazon.com" } });
  });

  it("offers the cloud prerequisite for Amazon browser sign-in", async () => {
    const { check, guides } = await chat();
    expect(await check("app", "Amazon")).toContain("Offered setup");
    expect(guides()[0].setupGuide?.target).toEqual({ kind: "cloud" });
    expect(guides()[0].setupGuide?.steps.at(-1)).toContain("amazon.com");
  });

  it("offers a workspace heartbeat switch for an eligible connected app and respects its current setting", async () => {
    const { s, check, guides } = await chat();
    const status = vi.spyOn(s.heartbeat.apps, "status");
    const workspace = s.personal.workspaceId;
    status.mockResolvedValue({ workspace, available: true, apps: [{ app: "gmail", name: "Gmail", enabled: true }] });
    expect(await check("heartbeat", "Gmail")).toContain("already checks");
    status.mockResolvedValue({ workspace, available: false, apps: [] });
    expect(await check("heartbeat", "Gmail")).toContain("unavailable");
    expect(guides()).toHaveLength(0);
    status.mockResolvedValue({ workspace, available: true, apps: [{ app: "gmail", name: "Gmail", enabled: false }] });
    s.settings.heartbeat = false;
    expect(await check("heartbeat", "Gmail")).toContain("Offered setup");
    expect(guides()[0].setupGuide?.steps).toEqual(["In Helpers → Work, set Heartbeat to 15 min.", "In Helpers → Work → Heartbeat apps, enable Gmail."]);
    expect(s.settings.heartbeat).toBe(false);
  });
});
