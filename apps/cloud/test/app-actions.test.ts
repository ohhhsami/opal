// Acting in the apps the owner signed in to (plan/43-app-actions.md): Composio's actions read right, and a run
// waits for the owner before the first read in an app and before every change.
import { describe, expect, it } from "vitest";
import type { Approval, SourceAction } from "@egg/schema";
import type { Core } from "../src/core.ts";
import { APP_CALLS, appCall, type Ask } from "../src/inside-apps.ts";
import { AppActions, RAN_MAX } from "../src/sources/app-actions.ts";
import { actionOf, argsOf, composio } from "../src/sources/composio.ts";
import { decide, requestApproval } from "../src/store/approvals.ts";
import { startRun } from "../src/store/runs.ts";
import { memoryDb } from "./db.ts";

const KEY = "ak_test_0123456789abcdef";
const USER = "egg-0011223344556677";

const SEND = { slug: "GMAIL_SEND_EMAIL", name: "Send Email", description: "Sends an email.", toolkit: { slug: "gmail", name: "Gmail" }, tags: ["createHint", "openWorldHint"],
  input_parameters: { properties: { recipient_email: { type: "string", description: "Who it goes to" }, subject: { type: "string" }, cc: { type: "array", items: { type: "string" } }, is_html: { type: "boolean" } }, required: ["recipient_email"] } };
const FETCH = { slug: "GMAIL_FETCH_EMAILS", name: "Fetch emails", human_description: "Reads recent mail.", toolkit: { slug: "gmail", name: "Gmail" }, tags: ["readOnlyHint"],
  input_parameters: { properties: { query: { type: "string" }, max_results: { type: "integer" }, format: { enum: ["full", "minimal"] } } } };
const UNHINTED = { slug: "GMAIL_ODD", name: "Odd", toolkit: { slug: "gmail", name: "Gmail" }, tags: [], input_parameters: {} };

/** Composio's tools and execution, as a stand-in that keeps what it was asked to do. */
function standIn(options: { signedIn?: string[]; result?: unknown; refused?: string } = {}) {
  const ran: { action: string; body: any }[] = [];
  const signed = new Set(options.signedIn ?? ["gmail"]);
  const fetcher = (async (url: string, init: RequestInit) => {
    const u = new URL(url);
    const path = u.pathname.replace("/api/v3.1", "");
    const json = (v: unknown, status = 200) => Response.json(v, { status });
    if ((init.headers as Record<string, string>)["x-api-key"] !== KEY) return json({ error: { message: "Invalid API key" } }, 401);
    if (path === "/connected_accounts") {
      const app = u.searchParams.get("toolkit_slugs");
      return json({ items: [...signed].filter((a) => !app || a === app).map((a) => ({ id: `ca_${a}`, status: "ACTIVE", is_disabled: false, toolkit: { slug: a } })) });
    }
    if (path === "/toolkits/gmail") return json({ slug: "gmail", name: "Gmail", meta: { logo: "" } });
    if (path === "/tools") return json({ items: [SEND, FETCH, { ...UNHINTED, is_deprecated: true }].filter((t) => t.toolkit.slug === u.searchParams.get("toolkit_slug")) });
    const one = /^\/tools\/([A-Z_]+)$/.exec(path);
    if (one) { const t = [SEND, FETCH, UNHINTED].find((x) => x.slug === one[1]); return t ? json(t) : json({ error: { message: "Tool not found" } }, 404); }
    const exec = /^\/tools\/execute\/([A-Z_]+)$/.exec(path);
    if (exec) {
      ran.push({ action: exec[1]!, body: JSON.parse(String(init.body)) });
      return options.refused ? json({ data: {}, error: options.refused, successful: false }) : json({ data: options.result ?? { ok: 1 }, error: null, successful: true });
    }
    return json({ error: { message: `no stand-in for ${path}` } }, 500);
  }) as unknown as typeof fetch;
  const source = composio(fetcher);
  const actions = new AppActions({ held: async () => ({ creds: { key: KEY }, user: USER }), source: () => source });
  return { actions, ran, source };
}

describe("Composio's actions", () => {
  it("reads an action's arguments, required first, with lists, choices and the source's words", () => {
    expect(argsOf(SEND.input_parameters)).toEqual([
      { key: "recipient_email", type: "string", required: true, about: "Who it goes to" },
      { key: "subject", type: "string", required: false, about: "" },
      { key: "cc", type: "string[]", required: false, about: "" },
      { key: "is_html", type: "boolean", required: false, about: "" },
    ]);
    expect(argsOf(FETCH.input_parameters).find((a) => a.key === "format")?.type).toBe("full|minimal");
  });

  it("counts an action as reading only when it is marked so and nothing else", () => {
    expect(actionOf(FETCH)?.reads).toBe(true);
    expect(actionOf(SEND)?.reads).toBe(false);
    expect(actionOf(UNHINTED)?.reads).toBe(false);
    expect(actionOf({ ...FETCH, tags: ["readOnlyHint", "destructiveHint"] })?.reads).toBe(false);
  });

  it("lists the apps signed in to, an app's actions without deprecated ones, and runs one as the owner's account", async () => {
    const w = standIn({ result: { messages: [{ subject: "Hi" }] } });
    expect(await w.actions.signedIn("composio")).toEqual([{ app: "gmail", name: "Gmail", logo: null }]);
    expect((await w.actions.actions("composio", "gmail", "send")).map((a) => a.action)).toEqual(["GMAIL_SEND_EMAIL", "GMAIL_FETCH_EMAILS"]);
    const fetch = (await w.actions.action("composio", "GMAIL_FETCH_EMAILS"))!;
    expect(await w.actions.run("composio", fetch, { query: "is:unread" })).toEqual({ ok: true, data: JSON.stringify({ messages: [{ subject: "Hi" }] }) });
    expect(w.ran[0]).toEqual({ action: "GMAIL_FETCH_EMAILS", body: { user_id: USER, connected_account_id: "ca_gmail", arguments: { query: "is:unread" } } });
  });

  it("checks the exact background account and read hint and returns compact metadata before the result cap", async () => {
    const w = standIn({ result: { messages: [{ subject: "Important", threadId: "abc123", messageText: "x".repeat(RAN_MAX * 2) }] } });
    const [account] = await w.actions.signedIn("composio", true);
    const fetch = actionOf(FETCH)!;
    await expect(w.actions.run("composio", fetch, {}, "gmail", "old")).rejects.toThrow("account changed");
    await expect(w.actions.run("composio", actionOf(SEND)!, {}, "gmail", account!.stamp)).rejects.toThrow("not a read");
    expect(w.ran).toHaveLength(0);
    const result = await w.actions.run("composio", fetch, {}, "gmail", account!.stamp);
    expect(JSON.parse(result.data)).toEqual({ messages: [{ subject: "Important", threadId: "abc123" }] });
  });

  it("says an app is not signed in to, passes on a refusal in the app's words, and cuts a long answer", async () => {
    const fetch = actionOf(FETCH)!;
    expect(await standIn({ signedIn: [] }).actions.run("composio", fetch, {})).toEqual({ ok: false, data: "Gmail is not signed in to. The owner connects it in Settings, Apps." });
    expect(await standIn({ refused: "Invalid query" }).actions.run("composio", fetch, {})).toEqual({ ok: false, data: "Invalid query" });
    const long = await standIn({ result: { text: "x".repeat(RAN_MAX * 2) } }).actions.run("composio", fetch, {});
    expect(long.data.length).toBeLessThan(RAN_MAX + 100);
    expect(long.data).toContain(`[cut at ${RAN_MAX} characters]`);
  });
});

/** A hatchling's object with a run going, its Hub replaced by the stand-in. */
function object(options: Parameters<typeof standIn>[0] = {}) {
  const sql = memoryDb();
  startRun(sql, { id: "run_1", trigger: "manual", task: "Answer my mail", base_commit: null }, new Date());
  sql.exec(`UPDATE runs SET status = 'running' WHERE id = 'run_1'`);
  const w = standIn(options);
  const hub = {
    appsSignedIn: () => w.actions.signedIn("composio"),
    appActions: (app: string, q: string) => w.actions.actions("composio", app, q),
    appAction: (slug: string) => w.actions.action("composio", slug),
    appRun: (a: SourceAction, args: Record<string, unknown>) => w.actions.run("composio", a, args),
  };
  const logged: string[] = [];
  const core = { id: "h_mail", sql, hub: () => hub, env: { HUB: { getByName: () => hub } }, log: (_k: string, text: string) => void logged.push(text) } as unknown as Core;
  const cards: Approval[] = [];
  const ask: Ask = (action, detail) => { const c = requestApproval(sql, { run: "run_1", action, detail, scheduled: false }, new Date()); cards.push(c); return c; };
  return { sql, core, ask, cards, ran: w.ran, logged, call: (body: Record<string, unknown>) => appCall(core, ask, body) };
}

describe("a run acting in an app", () => {
  it("asks before its first read in an app, then reads there for the rest of the run without asking", async () => {
    const o = object();
    const first = await o.call({ op: "run", action: "GMAIL_FETCH_EMAILS", args: { query: "is:unread" } });
    expect(first).toMatchObject({ ok: false, ask: { action: "Use Gmail", status: "waiting" } });
    expect(o.cards[0]!.detail).toContain("is:unread");
    expect(o.ran).toHaveLength(0);
    decide(o.sql, o.cards[0]!.id, "once", new Date());
    expect(await o.call({ op: "run", action: "GMAIL_FETCH_EMAILS", args: { query: "is:unread" }, approval: o.cards[0]!.id })).toMatchObject({ ok: true });
    expect(await o.call({ op: "run", action: "GMAIL_FETCH_EMAILS", args: {} })).toMatchObject({ ok: true });
    expect(o.cards).toHaveLength(1);
    expect(o.ran).toHaveLength(2);
  });

  it("asks before every change, shows the words, and spends each yes once", async () => {
    const o = object();
    const args = { recipient_email: "sam@example.com", subject: "Order", body: "Two boxes, please." };
    await o.call({ op: "run", action: "GMAIL_SEND_EMAIL", args });
    expect(o.cards[0]).toMatchObject({ action: "Gmail: Send Email" });
    expect(o.cards[0]!.detail).toContain("Two boxes, please.");
    decide(o.sql, o.cards[0]!.id, "once", new Date());
    expect(await o.call({ op: "run", action: "GMAIL_SEND_EMAIL", args, approval: o.cards[0]!.id })).toMatchObject({ ok: true });
    expect(await o.call({ op: "run", action: "GMAIL_SEND_EMAIL", args, approval: o.cards[0]!.id })).toEqual({ ok: false, error: "That approval was used already. Ask again." });
    expect(await o.call({ op: "run", action: "GMAIL_SEND_EMAIL", args })).toMatchObject({ ask: { status: "waiting" } });
    expect(o.ran).toHaveLength(1);
  });

  it("does not ask again for what the owner said Always to", async () => {
    const o = object();
    await o.call({ op: "run", action: "GMAIL_SEND_EMAIL", args: {} });
    decide(o.sql, o.cards[0]!.id, "always", new Date());
    await o.call({ op: "run", action: "GMAIL_SEND_EMAIL", args: {}, approval: o.cards[0]!.id });
    expect(await o.call({ op: "run", action: "GMAIL_SEND_EMAIL", args: { subject: "again" } })).toMatchObject({ ok: true });
    expect(o.ran).toHaveLength(2);
  });

  it("does nothing when denied, says what the owner added, and will not take a yes for something else", async () => {
    const o = object();
    await o.call({ op: "run", action: "GMAIL_SEND_EMAIL", args: {} });
    decide(o.sql, o.cards[0]!.id, "deny", new Date(), "Not to that address");
    expect(await o.call({ op: "run", action: "GMAIL_SEND_EMAIL", args: {}, approval: o.cards[0]!.id })).toEqual({ ok: false, error: "denied\nThe owner added: Not to that address" });
    const other = requestApproval(o.sql, { run: "run_1", action: "sign in to shop.example", detail: "", scheduled: false }, new Date());
    decide(o.sql, other.id, "once", new Date());
    expect(await o.call({ op: "run", action: "GMAIL_SEND_EMAIL", args: {}, approval: other.id })).toEqual({ ok: false, error: "That approval is for something else" });
    expect(o.ran).toHaveLength(0);
  });

  it("treats an action with no hint as a change, and stops at the most a run may do", async () => {
    const o = object();
    await o.call({ op: "run", action: "GMAIL_ODD" });
    expect(o.cards[0]!.action).toBe("Gmail: Odd");
    decide(o.sql, o.cards[0]!.id, "always", new Date());
    o.sql.exec(`INSERT INTO meta (k, v) VALUES ('apps.n.run_1', ?)`, JSON.stringify(APP_CALLS));
    expect(await o.call({ op: "run", action: "GMAIL_ODD", approval: o.cards[0]!.id })).toEqual({ ok: false, error: `${APP_CALLS} app actions is the most for one run` });
  });

  it("lists and finds without asking, and refuses outside a run", async () => {
    const o = object();
    expect(await o.call({ op: "list" })).toEqual({ ok: true, apps: [{ app: "gmail", name: "Gmail", logo: null }] });
    expect(await o.call({ op: "find", app: "gmail", query: "send" })).toMatchObject({ ok: true, actions: [{ action: "GMAIL_SEND_EMAIL" }, { action: "GMAIL_FETCH_EMAILS" }] });
    expect(await o.call({ op: "run", action: "NOPE_NOTHING" })).toEqual({ ok: false, error: "No action NOPE_NOTHING. Find it first." });
    expect(o.cards).toHaveLength(0);
    o.sql.exec(`UPDATE runs SET status = 'done'`);
    expect(await o.call({ op: "list" })).toEqual({ ok: false, error: "No run is going. App actions belong to a run." });
  });
});
