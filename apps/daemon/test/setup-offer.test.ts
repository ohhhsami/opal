import { type CatalogEntry, type ConnectionShown } from "@egg/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSettings } from "../src/config.ts";
import { editPriorities } from "../src/personal/profile.ts";
import { skipSetup, waitingSetups } from "../src/runs/setup-queue.ts";
import { refreshSetups, setupContext } from "../src/runs/setup-offer.ts";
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
    guides: () => s.stage.history(thread).filter(b => b.setupGuide) };
}

const listing: CatalogEntry = { slug: "notion", name: "Notion", kind: "link", category: "notes" };
function worker(s: Services, catalog: CatalogEntry[] = [listing], connections: ConnectionShown[] = []) {
  s.keys.cloudUrl = "https://cloud.test";
  s.keys.cloudToken = "stand-in";
  vi.spyOn(s.logins, "view").mockResolvedValue({ cloud: true, logins: [], open: null, failed: null });
  return vi.spyOn(s.reach, "call").mockImplementation(async (_method, path) => {
    if (path.startsWith("/catalog?")) return { apps: catalog };
    if (path === "/connections") return { connections };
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
    expect(waitingSetups(s)).toEqual([{ id: guides()[0].id, hatchling: "h_first", title: "Connect Notion?", ...guides()[0].setupGuide }]);
    expect(s.egg.stream.since(0).filter(e => e.type === "setups")).toMatchObject([{ setups: waitingSetups(s) }]);
    expect(guides()[0].setupGuide).toEqual({ target: { kind: "app", name: "Notion" }, steps: ["In Apps, select Notion, choose Connect and finish signing in."] });
    expect(remote.mock.calls.every(([method]) => method === "GET")).toBe(true);
  });

  it("keeps one connection across threads and clears it only on verified completion", async () => {
    const { s, check, tools } = await chat();
    const connections: ConnectionShown[] = [];
    const remote = worker(s, [listing], connections);
    await check("app", "Notion");
    const original = waitingSetups(s)[0];
    s.stage.newThread();
    expect(waitingSetups(s)).toEqual([original]);
    await tools().find(t => t.name === "offer_setup")!.handler({ kind: "app", name: "notion" });
    expect(waitingSetups(s)).toHaveLength(1);
    skipSetup(s, original.id);
    remote.mockRejectedValueOnce(new Error("offline"));
    await refreshSetups(s);
    expect(waitingSetups(s)[0].title).toBe("Connect Notion?");
    connections.push({ name: "Notion", slug: "notion", state: "again", how: "link", at: "now" });
    await refreshSetups(s);
    expect(waitingSetups(s)[0].title).toBe("Reconnect Notion?");
    connections[0].state = "on";
    await refreshSetups(s);
    expect(waitingSetups(s)).toEqual([]);
    expect(remote.mock.calls.every(([method]) => method === "GET")).toBe(true);
  });

  it("recovers a recent connection guide once and keeps its transcript after Not now", async () => {
    const { s, guides } = await chat();
    const bubble = s.stage.bubble("hatchling", "Connect Notion?", { setupGuide: { target: { kind: "app", name: "Notion" }, steps: ["Connect"] } });
    expect(waitingSetups(s).map(c => c.id)).toEqual([bubble.id]);
    skipSetup(s, bubble.id);
    expect(waitingSetups(s)).toEqual([]);
    expect(guides()).toEqual([bubble]);
  });

  it("follows a sign-in through prerequisites and keeps the request during browser sign-in", async () => {
    const { s, check } = await chat();
    await check("app", "Gmail");
    expect(waitingSetups(s)[0].target.kind).toBe("cloud");
    worker(s);
    const status = vi.spyOn(s.logins, "view").mockResolvedValue({ cloud: true, open: null, failed: null, logins: [] });
    await refreshSetups(s);
    const site = "mail.google.com";
    expect(waitingSetups(s)[0].target).toEqual({ kind: "app", name: site });
    status.mockResolvedValue({ cloud: true, open: site, failed: null, logins: [] });
    await refreshSetups(s);
    expect(waitingSetups(s)).toHaveLength(1);
    status.mockResolvedValue({ cloud: true, open: null, failed: null, logins: [{ site, domains: ["google.com"], at: "now" }] });
    await check("site", site);
    expect(waitingSetups(s)).toEqual([]);
  });

  it("uses a configured app and offers nothing when the connection cannot be verified", async () => {
    const { s, check, guides } = await chat();
    const remote = worker(s, [], [{ name: "Notion", slug: "notion", state: "on", how: "link", at: "now" }]);
    expect(await check("app", "notion")).toContain("already connected");
    remote.mockRejectedValue(new Error("offline"));
    expect(await check("app", "notion")).toContain("Could not verify");
    expect(guides()).toHaveLength(0);
  });

  it("offers discovery for an app outside the native catalog", async () => {
    const { s, check, guides } = await chat();
    worker(s, []);
    expect(await check("app", "Slack")).toContain("Offered setup");
    expect(guides()[0].setupGuide?.steps.join(" ")).toContain("search for Slack");
    expect(guides()[0].text).toBe("Find a connection for Slack?");
    expect(guides()[0].setupGuide?.steps.join(" ")).not.toContain("Composio");
  });

  it("keeps a direct connection when the website route is absent or unavailable", async () => {
    const { s, check, guides } = await chat();
    worker(s, [], [{ name: "Gmail", slug: "gmail", state: "on", how: "link", at: "now" }]);
    vi.spyOn(s.logins, "view").mockResolvedValueOnce({ cloud: true, open: null, failed: null, logins: [] })
      .mockRejectedValueOnce(new Error("offline"));
    expect(await check("app", "Gmail")).toContain("already connected");
    expect(await check("app", "mail.google.com")).toContain("already connected");
    expect(guides()).toHaveLength(0);
  });

  it("recognises a saved hostname even when passed as an app", async () => {
    const { s, check, guides } = await chat();
    const remote = worker(s);
    vi.spyOn(s.logins, "view").mockResolvedValue({ cloud: true, open: null, failed: null, logins: [
      { site: "portal.example", domains: ["portal.example"], at: "now" },
    ] });
    expect(await check("app", "portal.example")).toContain("already connected");
    expect(remote.mock.calls.every(([, path]) => ["/apps/access", "/connections"].includes(path))).toBe(true);
    expect(guides()).toHaveLength(0);
  });

  it("offers browser sign-in when Gmail has no session", async () => {
    const { s, check, guides } = await chat();
    const remote = worker(s, []);
    vi.spyOn(s.logins, "view").mockResolvedValue({ cloud: true, open: null, failed: null, logins: [] });
    expect(await check("app", "Gmail")).toContain("Offered setup");
    expect(guides()[0].setupGuide).toEqual({
      target: { kind: "app", name: "mail.google.com" },
      steps: ["In Apps, search for mail.google.com and choose Sign in. After signing in, return to Opal and select “Save my sign in”."],
    });
    expect(remote.mock.calls.every(([, path]) => ["/apps/access", "/connections"].includes(path))).toBe(true);
  });

  it("uses Calendar immediately after saving without consulting or suggesting Composio", async () => {
    const { s, check, guides } = await chat();
    const remote = worker(s);
    const site = "calendar.google.com";
    const view = vi.spyOn(s.logins, "view").mockResolvedValueOnce({ cloud: true, open: site, failed: null, logins: [] })
      .mockResolvedValue({ cloud: true, open: null, failed: null, logins: [{ site, domains: ["google.com"], at: "2026-12-15T00:00:00.000Z" }] });
    expect(await check("app", "Google Calendar")).toContain("in progress");
    expect(await check("app", "Composio")).toContain("retired");
    for (const name of ["Google Calendar", "calendar", "gcal", site, "google_calendar", "Google Calendar via Composio", "Google Calendar (Composio)"]) {
      expect(await check("app", name)).toContain("Google Calendar is already connected through a saved website sign-in");
    }
    const heartbeat = await check("heartbeat", "Google Calendar");
    expect(heartbeat).toContain("Heartbeat cannot use browser sign-ins");
    expect(heartbeat).not.toContain("Composio");
    expect(remote.mock.calls.every(([, path]) => ["/apps/access", "/connections"].includes(path))).toBe(true);
    expect(guides()).toHaveLength(0);
    view.mockRejectedValue(new Error("offline"));
    expect(await check("app", "Calendar")).toContain("Could not verify");
    expect(guides()).toHaveLength(0);
  });

  it("uses a saved browser login without checking the app provider", async () => {
    const { s, check, guides } = await chat();
    const remote = worker(s, []);
    vi.spyOn(s.logins, "view").mockResolvedValue({ cloud: true, open: null, failed: null, logins: [
      { site: "drive.google.com", domains: ["google.com"], at: "2026-12-15T00:00:00.000Z" },
    ] });
    expect(await check("app", "Google Drive")).toContain("opens drive.google.com automatically");
    expect(remote.mock.calls.every(([, path]) => ["/apps/access", "/connections"].includes(path))).toBe(true);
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
    status.mockResolvedValue({ workspace, available: true, apps: [{ app: "github", name: "GitHub", enabled: true }] });
    expect(await check("heartbeat", "GitHub")).toContain("already checks");
    status.mockResolvedValue({ workspace, available: false, apps: [] });
    expect(await check("heartbeat", "GitHub")).toContain("unavailable");
    expect(guides()).toHaveLength(0);
    status.mockResolvedValue({ workspace, available: true, apps: [{ app: "github", name: "GitHub", enabled: false }] });
    s.settings.heartbeat = false;
    expect(await check("heartbeat", "GitHub")).toContain("Offered setup");
    expect(guides()[0].setupGuide?.steps).toEqual(["In Helpers → Work, set Heartbeat to 15 min.", "In Helpers → Work → Heartbeat apps, enable GitHub."]);
    expect(s.settings.heartbeat).toBe(false);
    expect(waitingSetups(s)[0].target.kind).toBe("heartbeat");
    s.settings.heartbeat = true;
    await refreshSetups(s);
    expect(waitingSetups(s)[0].steps).toEqual(["In Helpers → Work → Heartbeat apps, enable GitHub."]);
    status.mockResolvedValue({ workspace, available: true, apps: [{ app: "github", name: "GitHub", enabled: true }] });
    await refreshSetups(s);
    expect(waitingSetups(s)).toEqual([]);
  });
});
