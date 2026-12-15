// The machine's `apps` MCP server (plan/58-connections.md): it speaks both MCP eras, its tools are egg-app and
// egg-login, a card waits for the owner's yes, and a yes to use an app covers its conversation for two hours.
import { describe, expect, it } from "vitest";
import type { Approval, SourceAction } from "@egg/schema";
import type { Core } from "../src/core.ts";
import { appCall, type AppAnswer, type AppAsk, type Ask, YES_COVERS_MS } from "../src/inside-apps.ts";
import { relay, TOOLS, VERSIONS, WAIT_MS, type RelayDeps } from "../src/relay.ts";
import { decide, requestApproval } from "../src/store/approvals.ts";
import { startRun } from "../src/store/runs.ts";
import { memoryDb, pip } from "./db.ts";

const NOW = new Date("2026-12-09T10:00:00Z");
const card = (status: Approval["status"]): Approval => ({ id: "ap_1", run: "run_1", action: "Tracker: Create issue", detail: "", status, at: NOW.toISOString() } as Approval);

function deps(over: Partial<RelayDeps> = {}) {
  const asked: unknown[] = [];
  const d: RelayDeps = {
    app: async (b: AppAsk): Promise<AppAnswer> => {
      asked.push(b);
      if (b.op === "list") return { ok: true, facts: "Current", apps: [{ app: "tracker", name: "Tracker", at: "a" }], sites: [{ site: "shop.example", at: "b" }] };
      if (b.op === "find") return { ok: true, actions: [] };
      return b.approval === "ap_1" ? { ok: true, data: "done" } : { ok: false, ask: card("waiting") };
    },
    login: async () => ({ ok: true, opened: "Opened shop.example" }) as never,
    status: async () => card("waiting"),
    wait: async () => undefined,
    ...over,
  };
  return { d, asked };
}
const rpc = async (d: RelayDeps, body: unknown, method = "POST") => {
  const r = await relay(new Request("http://egg.internal/h/h_1/mcp", { method, ...(method === "POST" ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) }), d);
  return { status: r.status, body: r.status === 200 || r.status === 400 ? await r.json() as any : null };
};
const call = (d: RelayDeps, name: string, args: unknown) => rpc(d, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name, arguments: args } });

describe("the relay", () => {
  it("speaks both eras, lists its four tools, and takes no batches or GETs", async () => {
    const { d } = deps();
    expect((await rpc(d, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } })).body.result.protocolVersion).toBe("2025-06-18");
    expect((await rpc(d, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "1999-01-01" } })).body.result.protocolVersion).toBe("2025-11-25");
    expect((await rpc(d, { jsonrpc: "2.0", id: 2, method: "server/discover" })).body.result.supportedVersions).toEqual(VERSIONS);
    expect((await rpc(d, { jsonrpc: "2.0", id: 2, method: "tools/list" })).body.result.tools.map((t: { name: string }) => t.name)).toEqual(TOOLS.map((t) => t.name));
    expect(await rpc(d, { jsonrpc: "2.0", method: "notifications/initialized" })).toEqual({ status: 202, body: null });
    expect((await rpc(d, [{ jsonrpc: "2.0", id: 1, method: "ping" }])).status).toBe(400);
    expect((await rpc(d, null, "GET")).status).toBe(405);
    expect((await rpc(d, { jsonrpc: "2.0", id: 9, method: "nope" })).body.error.code).toBe(-32601);
    expect((await call(d, "rm_rf", {})).body.error.code).toBe(-32602);
  });

  it("lists apps and sites together", async () => {
    const { d } = deps();
    expect(JSON.parse((await call(d, "apps_list", {})).body.result.content[0].text)).toEqual({ facts: "Current", apps: [{ app: "tracker", name: "Tracker", at: "a" }], sites: [{ site: "shop.example", at: "b" }] });
    expect((await call(d, "apps_find", { app: "tracker", query: "x" })).body.result.content[0].text).toBe("Nothing found. Try other words.");
  });

  it("keeps the other source when one connection list is unavailable", async () => {
    const offline = async (): Promise<never> => { throw new Error("offline"); };
    const list = async (over: Partial<RelayDeps>) => (await call(deps(over).d, "apps_list", {})).body.result;
    for (const view of [{ apps: null, sites: [{ site: "shop.example", at: "a" }] }, { apps: [], sites: null }, { apps: [], sites: [] }]) {
      const answer = await list({ app: async () => ({ ok: true, facts: "Current", ...view }) });
      expect(JSON.parse(answer.content[0].text)).toEqual({ facts: "Current", ...view });
    }
    expect(await list({ app: offline })).toMatchObject({ isError: true, content: [{ text: "Could not verify connections. Try again." }] });
  });

  it("waits for the owner's yes, then calls again with it", async () => {
    let polls = 0;
    const { d, asked } = deps({ status: async () => card(++polls < 3 ? "waiting" : "once") });
    expect((await call(d, "apps_run", { action: "tracker.create_issue", args: { title: "Boxes" } })).body.result).toEqual({ content: [{ type: "text", text: "done" }] });
    expect(asked).toEqual([{ op: "run", action: "tracker.create_issue", args: { title: "Boxes" }, approval: undefined }, { op: "run", action: "tracker.create_issue", args: { title: "Boxes" }, approval: "ap_1" }]);
  });

  it("hands back the card's id when the owner has not answered in time", async () => {
    let waited = 0;
    const { d } = deps({ wait: async (ms) => void (waited += ms) });
    const text = (await call(d, "apps_run", { action: "tracker.create_issue" })).body.result.content[0].text;
    expect(text).toBe(`Waiting for the owner's yes on "Tracker: Create issue". Call again with approval "ap_1".`);
    expect(waited).toBeGreaterThanOrEqual(WAIT_MS);
    expect((await call(d, "apps_run", { action: "tracker.create_issue", approval: "ap_1" })).body.result.content[0].text).toBe("done");
  });

  it("opens a site signed in through the same call as egg-login", async () => {
    const seen: unknown[] = [];
    const { d } = deps({ login: async (b) => { seen.push(b); return { ok: true, opened: "Opened shop.example" } as never; } });
    expect((await call(d, "site_open", { site: "shop.example", renew: true })).body.result.content[0].text).toContain("Opened shop.example");
    expect(seen).toEqual([{ site: "shop.example", renew: true, approval: undefined }]);
  });
});

describe("a yes to use an app", () => {
  const LIST: SourceAction = { action: "tracker.list_issues", app: "tracker", appName: "Tracker", name: "List issues", does: "", args: [], reads: true };
  /** A new run in a conversation, at a time, against one object. */
  function world() {
    const sql = memoryDb();
    const hub = { appAction: async () => LIST, appRun: async () => ({ ok: true, data: "issues" }), appsSignedIn: async () => [] };
    const core = { identity: () => ({ hatchling: pip }), id: "h_1", sql, hub: () => hub, env: { HUB: { getByName: () => hub } }, log: () => undefined } as unknown as Core;
    const run = (id: string, scope: string | null, at: Date) => {
      sql.exec(`UPDATE runs SET status = 'done' WHERE status != 'done'`);
      startRun(sql, { id, trigger: "conversation", task: "Triage", base_commit: null, scope }, at);
      sql.exec(`UPDATE runs SET status = 'running' WHERE id = ?`, id);
      const cards: Approval[] = [];
      const ask: Ask = (action, detail) => { const c = requestApproval(sql, { run: id, action, detail, scheduled: false }, at); cards.push(c); return c; };
      return { cards, call: (b: AppAsk) => appCall(core, ask, b, () => at) };
    };
    return { sql, run };
  }
  const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

  it("covers later runs in the same conversation for two hours, and no other conversation", async () => {
    const w = world();
    const first = w.run("run_1", "thread_1", at(0));
    expect(await first.call({ op: "run", action: LIST.action })).toMatchObject({ ok: false, ask: { action: "Use Tracker" } });
    expect(first.cards[0]!.detail).toContain("Covers this conversation for 2 hours");
    decide(w.sql, first.cards[0]!.id, "once", at(1));
    expect(await first.call({ op: "run", action: LIST.action, approval: first.cards[0]!.id })).toMatchObject({ ok: true });

    const second = w.run("run_2", "thread_1", at(90));
    expect(await second.call({ op: "run", action: LIST.action })).toEqual({ ok: true, data: "issues" });
    expect(second.cards).toHaveLength(0);

    const elsewhere = w.run("run_3", "thread_2", at(91));
    expect(await elsewhere.call({ op: "run", action: LIST.action })).toMatchObject({ ask: { action: "Use Tracker" } });

    const late = w.run("run_4", "thread_1", at(YES_COVERS_MS / 60_000 + 5));
    expect(await late.call({ op: "run", action: LIST.action })).toMatchObject({ ask: { action: "Use Tracker" } });
  });

  it("is not carried by a run with no conversation, and says nothing of two hours there", async () => {
    const w = world();
    const first = w.run("run_1", null, at(0));
    await first.call({ op: "run", action: LIST.action });
    expect(first.cards[0]!.detail).not.toContain("2 hours");
    decide(w.sql, first.cards[0]!.id, "once", at(1));
    const second = w.run("run_2", null, at(2));
    expect(await second.call({ op: "run", action: LIST.action })).toMatchObject({ ask: { action: "Use Tracker" } });
  });
});
