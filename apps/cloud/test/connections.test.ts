// Connections (plan/58-connections.md): Opal's own catalog of MCP servers, signed in to by the worker as an OAuth
// client, kept sealed, and spoken to in either MCP era. A stand-in app server and sign-in server play the other side.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Listing, type SourceAction } from "@egg/schema";
import { CATALOG } from "../catalog/index.ts";
import { Connections, ranOf, RAN_MAX, toolAction } from "../src/connections/connections.ts";
import { LEGACY, McpClient, messageOf, MODERN } from "../src/connections/mcp-client.ts";
import { challengeOf, challengeParam, discover } from "../src/connections/oauth.ts";
import { memoryDb } from "./db.ts";

const NOW = new Date("2026-12-09T10:00:00Z");
const SERVER = "https://mcp.tracker.example/mcp";
const ISSUER = "https://auth.tracker.example";
const ORIGIN = "https://egg.example.workers.dev";
const TOOLS = [
  { name: "list_issues", title: "List issues", description: "Lists   issues.", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { team: { type: "string" } }, required: ["team"] } },
  { name: "create_issue", description: "Creates an issue.", inputSchema: { type: "object", properties: { title: { type: "string" } } } },
  { name: "delete_issue", annotations: { readOnlyHint: true, destructiveHint: true }, inputSchema: {} },
];
const OWN: Listing[] = [
  { slug: "tracker", name: "Tracker", category: "work", url: SERVER, auth: { kind: "link" } },
  { slug: "keyed", name: "Keyed", category: "code", url: "https://keyed.example/mcp", auth: { kind: "key", fields: [{ id: "token", label: "Token", header: "Authorization", prefix: "Bearer " }] } },
];

type World = {
  era: "modern" | "legacy"; auth: "none" | "oauth"; cimd: boolean; refreshes: boolean;
  access: string; key: string; session: string | null; sessions: number; challenge: string | null; registered: number;
  seen: { method: string; headers: Record<string, string>; body: any }[];
  tokens: URLSearchParams[];
};

/** The app's MCP server, its protected resource metadata and its authorization server, as one fetch. */
function standIn(over: Partial<World> = {}) {
  const w: World = { era: "modern", auth: "oauth", cimd: false, refreshes: true, access: "at_1", key: "k_good", session: null, sessions: 0, challenge: null, registered: 0, seen: [], tokens: [], ...over };
  const json = (v: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(v, { status, headers });
  const fetcher = (async (input: string, init: RequestInit = {}) => {
    const u = new URL(input);
    const headers = Object.fromEntries(new Headers(init.headers).entries());
    if (u.origin === "https://mcp.tracker.example" && u.pathname === "/.well-known/oauth-protected-resource/mcp")
      return json({ resource: SERVER, authorization_servers: [ISSUER], scopes_supported: ["read", "write"] });
    if (u.origin === ISSUER && u.pathname === "/.well-known/oauth-authorization-server")
      return json({ issuer: ISSUER, authorization_endpoint: `${ISSUER}/authorize`, token_endpoint: `${ISSUER}/token`, registration_endpoint: `${ISSUER}/register`, code_challenge_methods_supported: ["S256"], client_id_metadata_document_supported: w.cimd });
    if (u.origin === ISSUER && u.pathname === "/register") { w.registered++; return json({ client_id: "dcr_1" }, 201); }
    if (u.origin === ISSUER && u.pathname === "/token") {
      const f = new URLSearchParams(String(init.body));
      w.tokens.push(f);
      if (f.get("resource") !== SERVER) return json({ error: "invalid_target" }, 400);
      if (f.get("grant_type") === "authorization_code") {
        if (f.get("code") !== "code_1" || (await challengeOf(f.get("code_verifier") ?? "")) !== w.challenge) return json({ error: "invalid_grant" }, 400);
        return json({ access_token: w.access, refresh_token: "rt_1", expires_in: 3600 });
      }
      if (f.get("grant_type") === "refresh_token" && w.refreshes && f.get("refresh_token") === "rt_1") { w.access = "at_2"; return json({ access_token: "at_2", expires_in: 3600 }); }
      return json({ error: "invalid_grant" }, 400);
    }
    if (u.href === SERVER || u.href === "https://keyed.example/mcp") {
      const body = JSON.parse(String(init.body));
      w.seen.push({ method: body.method, headers, body });
      const wanted = u.href === SERVER ? (w.auth === "oauth" ? `Bearer ${w.access}` : null) : `Bearer ${w.key}`;
      if (wanted && headers.authorization !== wanted)
        return new Response(null, { status: 401, headers: { "WWW-Authenticate": `Bearer resource_metadata="https://mcp.tracker.example/.well-known/oauth-protected-resource/mcp", scope="read"` } });
      if (w.era === "legacy") {
        if (headers["mcp-protocol-version"] === MODERN) return json({ jsonrpc: "2.0", id: body.id, error: { code: -32600, message: "Bad request" } }, 400);
        if (body.method === "initialize") { w.session = `s_${++w.sessions}`; return json({ jsonrpc: "2.0", id: body.id, result: { protocolVersion: LEGACY } }, 200, { "Mcp-Session-Id": w.session }); }
        if (body.method === "notifications/initialized") return new Response(null, { status: 202 });
        if (headers["mcp-session-id"] !== w.session) return new Response("no session", { status: 404 });
      }
      const result = body.method === "tools/list"
        ? (body.params?.cursor ? { tools: TOOLS.slice(2) } : { tools: TOOLS.slice(0, 2), nextCursor: "p2" })
        : { content: [{ type: "text", text: `ran ${body.params.name} ${JSON.stringify(body.params.arguments)}` }] };
      // The newer era answers as an event stream, to read it from one.
      if (w.era === "modern") return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: body.id, result })}\n\n`, { headers: { "Content-Type": "text/event-stream" } });
      return json({ jsonrpc: "2.0", id: body.id, result });
    }
    return json({ error: `no stand-in for ${u.href}` }, 500);
  }) as unknown as typeof fetch;
  return { w, fetcher };
}

function connections(over: Partial<World> = {}) {
  const s = standIn(over);
  const sealed = new Map<string, string>();
  let now = NOW;
  const sql = memoryDb();
  let changes = 0;
  const c = new Connections({
    sql, fetcher: s.fetcher, catalog: OWN, now: () => now,
    changed: () => { changes++; },
    seal: async (name, value) => { sealed.set(name, value); return { iv: name, ct: `sealed:${name}` }; },
    open: async (name, box) => (box.iv === name ? sealed.get(name) ?? null : null),
  });
  /** Adds, follows the link as the owner, and comes back. */
  const signIn = async (slug = "tracker") => {
    const added = await c.add({ slug }, ORIGIN);
    if (!("link" in added)) throw new Error(JSON.stringify(added));
    const link = new URL(added.link);
    s.w.challenge = link.searchParams.get("code_challenge");
    return { link, back: await c.back(link.searchParams.get("state")!, "code_1", ISSUER) };
  };
  return { c, ...s, sql, sealed, signIn, changes: () => changes, later: (ms: number) => { now = new Date(now.getTime() + ms); } };
}

describe("the catalog", () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "catalog");
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  it("has one valid file a listing, named by its slug, over https", () => {
    for (const f of files) {
      const l = Listing.parse(JSON.parse(readFileSync(join(dir, f), "utf8")));
      expect(f).toBe(`${l.slug}.json`);
    }
  });
  it("names every file in its index, once", () => {
    expect(CATALOG.map((l) => `${l.slug}.json`).sort()).toEqual(files.sort());
    expect(new Set(CATALOG.map((l) => l.slug)).size).toBe(CATALOG.length);
  });
  it("shows Settings no address", () => {
    const c = connections().c;
    expect(c.catalog("")).toEqual([{ slug: "keyed", name: "Keyed", category: "code", kind: "key", fields: [{ id: "token", label: "Token" }] }, { slug: "tracker", name: "Tracker", category: "work", kind: "link" }]);
    expect(c.catalog("track").map((e) => e.slug)).toEqual(["tracker"]);
  });
});

describe("an MCP server's tools as actions", () => {
  it("projects native heartbeat metadata before a long provider description can truncate the result", () => {
    const issues = [{ identifier: "ENG-12", title: "Ship Spring", description: "x".repeat(30000), priority: { value: 1 } }];
    const reply = ranOf({ content: [{ type: "text", text: JSON.stringify({ issues }) }] }, "linear.list_issues");
    expect(JSON.parse(reply.data)).toEqual({ issues: [{ identifier: "ENG-12", title: "Ship Spring", priority: 1 }] });
  });
  it("reads only when marked read-only and not destructive", () => {
    const [list, create, del] = TOOLS.map((t) => toolAction("tracker", "Tracker", t));
    expect(list).toMatchObject({ action: "tracker.list_issues", name: "List issues", does: "Lists issues.", reads: true, args: [{ key: "team", required: true }] });
    expect(create).toMatchObject({ action: "tracker.create_issue", name: "create_issue", reads: false });
    expect(del!.reads).toBe(false);
    expect(toolAction("tracker", "Tracker", { name: "bad name!" })).toBeNull();
  });
  it("gives back text, structured content when there is none, an error, and a cut", () => {
    expect(ranOf({ content: [{ type: "text", text: "a" }, { type: "image" }, { type: "text", text: "b" }] })).toEqual({ ok: true, data: "a\nb" });
    expect(ranOf({ content: [], structuredContent: { n: 1 } })).toEqual({ ok: true, data: '{"n":1}' });
    expect(ranOf({ content: [{ type: "text", text: "no" }], isError: true })).toEqual({ ok: false, data: "no" });
    expect(ranOf({ resultType: "input_required" }).ok).toBe(false);
    expect(ranOf({ content: [{ type: "text", text: "x".repeat(RAN_MAX + 5) }] }).data).toContain(`[cut at ${RAN_MAX} characters]`);
  });
});

describe("speaking MCP", () => {
  it("sends the newer revision with no handshake, its headers, and reads an event stream", async () => {
    const s = standIn({ auth: "none" });
    const r = await new McpClient(s.fetcher).request({ url: SERVER, headers: {}, era: null }, "tools/call", { name: "list_issues", arguments: {} });
    expect(r).toMatchObject({ ok: true, era: "modern" });
    expect(s.w.seen.map((x) => x.method)).toEqual(["tools/call"]);
    expect(s.w.seen[0]!.headers).toMatchObject({ "mcp-protocol-version": MODERN, "mcp-method": "tools/call", "mcp-name": "list_issues" });
    expect(s.w.seen[0]!.body.params._meta["io.modelcontextprotocol/protocolVersion"]).toBe(MODERN);
  });
  it("falls back to the older handshake, keeps its session, and makes a new one when it is forgotten", async () => {
    const s = standIn({ auth: "none", era: "legacy" });
    const client = new McpClient(s.fetcher);
    expect(await client.request({ url: SERVER, headers: {}, era: null }, "tools/list")).toMatchObject({ ok: true, era: "legacy" });
    expect(s.w.seen.map((x) => x.method)).toEqual(["tools/list", "initialize", "notifications/initialized", "tools/list"]);
    expect(s.w.seen[3]!.headers).toMatchObject({ "mcp-session-id": "s_1", "mcp-protocol-version": LEGACY });
    await client.request({ url: SERVER, headers: {}, era: "legacy" }, "tools/list");
    expect(s.w.sessions).toBe(1);
    s.w.session = "s_lost";
    expect(await client.request({ url: SERVER, headers: {}, era: "legacy" }, "tools/list")).toMatchObject({ ok: true });
    expect(s.w.sessions).toBe(2);
  });
  it("picks its own answer out of a stream", () => {
    const stream = `data: {"jsonrpc":"2.0","method":"notifications/progress"}\n\ndata: {"jsonrpc":"2.0","id":7,"result":{"a":1}}\n\n`;
    expect(messageOf("text/event-stream", stream, 7)).toEqual({ jsonrpc: "2.0", id: 7, result: { a: 1 } });
    expect(messageOf("text/event-stream", stream, 8)).toBeNull();
  });
});

describe("signing in to an app", () => {
  it("finds the sign-in from the server's 401", async () => {
    expect(challengeParam(`Bearer error="invalid_token", resource_metadata="https://x/m", scope=read`, "scope")).toBe("read");
    const found = await discover(standIn().fetcher, SERVER, `Bearer resource_metadata="https://mcp.tracker.example/.well-known/oauth-protected-resource/mcp", scope="read"`);
    expect(found).toMatchObject({ resource: SERVER, scope: "read", server: { issuer: ISSUER, token: `${ISSUER}/token`, register: `${ISSUER}/register` } });
  });

  it("sends the owner to the app with PKCE and the resource, then keeps the tokens sealed", async () => {
    const o = connections();
    const { link, back } = await o.signIn();
    expect(link.origin + link.pathname).toBe(`${ISSUER}/authorize`);
    expect(Object.fromEntries(link.searchParams)).toMatchObject({ response_type: "code", client_id: "dcr_1", redirect_uri: `${ORIGIN}/connect/back`, code_challenge_method: "S256", resource: SERVER, scope: "read" });
    expect(back).toEqual({ name: "Tracker" });
    expect(o.c.list()).toEqual([{ slug: "tracker", name: "Tracker", how: "link", state: "on", at: NOW.toISOString() }]);
    expect(JSON.stringify(o.sql.exec(`SELECT * FROM connections`))).not.toContain("at_1");
    expect(JSON.parse(o.sealed.get("connection:tracker")!)).toMatchObject({ kind: "oauth", tokens: { access: "at_1", refresh: "rt_1" } });
  });

  it("uses Opal's client document where the app takes one, and registers nothing", async () => {
    const o = connections({ cimd: true });
    const { link } = await o.signIn();
    expect(link.searchParams.get("client_id")).toBe(`${ORIGIN}/connect/client.json`);
    expect(o.w.registered).toBe(0);
  });

  it("takes each coming back once, from the right issuer, within ten minutes", async () => {
    const o = connections();
    const added = await o.c.add({ slug: "tracker" }, ORIGIN);
    const link = new URL((added as { link: string }).link);
    o.w.challenge = link.searchParams.get("code_challenge");
    const state = link.searchParams.get("state")!;
    expect(await o.c.back(state, "code_1", "https://evil.example")).toEqual({ error: "Not connected" });
    expect(await o.c.back(state, "code_1", ISSUER)).toEqual({ error: "Not connected" });
    const again = new URL(((await o.c.add({ slug: "tracker" }, ORIGIN)) as { link: string }).link);
    o.later(11 * 60_000);
    expect(await o.c.back(again.searchParams.get("state")!, "code_1", ISSUER)).toEqual({ error: "Not connected" });
    expect(o.c.list()).toEqual([]);
  });

  it("connects at once a server that asks no sign-in, and by its address", async () => {
    const o = connections({ auth: "none" });
    expect(await o.c.add({ url: "https://mcp.tracker.example/mcp" }, ORIGIN)).toEqual({ connections: [{ slug: "tracker-example", name: "tracker.example", how: "address", state: "on", at: NOW.toISOString(), url: SERVER }] });
    expect(await o.c.add({ slug: "nothing" }, ORIGIN)).toEqual({ error: "Not in the catalog" });
    expect(await o.c.add({ slug: "keyed" }, ORIGIN)).toEqual({ error: "Needs its key" });
  });

  it("checks a key with the server before keeping it", async () => {
    const o = connections();
    expect(await o.c.putKey("keyed", { token: "k_bad" })).toEqual({ error: "Keyed refused the key" });
    expect(await o.c.putKey("keyed", { token: "line\nbreak" })).toEqual({ error: "Fill in Token" });
    expect(await o.c.putKey("keyed", { token: "k_good" })).toMatchObject({ connections: [{ slug: "keyed", how: "key" }] });
    expect(JSON.parse(o.sealed.get("connection:keyed")!)).toEqual({ kind: "key", headers: { Authorization: "Bearer k_good" } });
  });
});

describe("using a connected app", () => {
  it("lists every page of tools, finds by words, and runs with the sign-in", async () => {
    const o = connections();
    await o.signIn();
    expect((await o.c.actions("tracker", "")).map((a) => a.action)).toEqual(["tracker.list_issues", "tracker.create_issue", "tracker.delete_issue"]);
    expect((await o.c.actions("tracker", "create")).map((a) => a.action)).toEqual(["tracker.create_issue"]);
    const create = (await o.c.action("tracker.create_issue"))!;
    expect(await o.c.run(create, { title: "Boxes" })).toEqual({ ok: true, data: 'ran create_issue {"title":"Boxes"}' });
    expect(o.w.seen.at(-1)!.headers.authorization).toBe("Bearer at_1");
    expect(await o.c.action("other.create_issue")).toBeNull();
  });

  it("gives same-tick replacement and deletion distinct versions and invalidates legacy sessions", async () => {
    const o = connections({ era: "legacy" });
    await o.signIn();
    const old = (await o.c.action("tracker.list_issues"))!;
    const session = o.w.session;
    await o.signIn();
    expect(await o.c.action(old.action, old.stamp)).toBeNull();
    await expect(o.c.actions("tracker", "", old.stamp)).rejects.toThrow("changed");
    const replacement = (await o.c.action(old.action))!;
    expect(o.w.session).not.toBe(session);
    expect((await o.c.actions("tracker", "list"))[0]!.stamp).toBe(replacement.stamp);
    expect(await o.c.run(replacement, {}, undefined, old.stamp)).toMatchObject({ ok: false, data: expect.stringContaining("changed") });
    o.c.remove("tracker");
    await o.signIn();
    const after = (await o.c.action(old.action))!;
    expect(new Set([old.stamp, replacement.stamp, after.stamp]).size).toBe(3);
    expect(o.changes()).toBe(4);
  });

  it("does not restore a removed app when its pending sign-in comes back", async () => {
    const o = connections();
    const pending = await o.c.add({ slug: "tracker" }, ORIGIN);
    const link = new URL((pending as { link: string }).link);
    await o.signIn();
    o.w.challenge = link.searchParams.get("code_challenge");
    o.c.remove("tracker");
    expect(await o.c.back(link.searchParams.get("state")!, "code_1", ISSUER)).toMatchObject({ error: expect.stringContaining("changed") });
    expect(o.c.list()).toEqual([]);
    expect(o.changes()).toBe(2);
  });

  it("refuses an earlier action after an account reconnect", async () => {
    const o = connections();
    await o.signIn();
    const create = (await o.c.action("tracker.create_issue"))!;
    o.c.remove("tracker");
    o.later(60_000);
    await o.signIn();
    expect(await o.c.run(create, { title: "Boxes" })).toMatchObject({ ok: false, data: "The app connection has changed" });
  });

  it("renews a token that ran out, and asks for a sign-in again when it cannot", async () => {
    const o = connections();
    await o.signIn();
    o.later(2 * 60 * 60_000);
    const list = (await o.c.action("tracker.list_issues"))!;
    expect(await o.c.run(list, { team: "a" })).toMatchObject({ ok: true });
    expect(o.w.tokens.at(-1)!.get("grant_type")).toBe("refresh_token");
    expect(o.w.seen.at(-1)!.headers.authorization).toBe("Bearer at_2");
    o.w.access = "at_revoked";
    o.w.refreshes = false;
    expect(await o.c.run(list, { team: "a" })).toEqual({ ok: false, data: "Tracker needs signing in again. The owner does it in Settings, Apps." });
    expect(o.c.list()[0]!.state).toBe("again");
    expect(o.changes()).toBe(2);
    expect(o.c.signedIn()).toEqual([]);
  });

  it("finds a legacy server's era once and keeps it", async () => {
    const o = connections({ era: "legacy", auth: "none" });
    await o.c.add({ slug: "tracker" }, ORIGIN);
    expect(o.sql.exec(`SELECT era FROM connections`)).toEqual([{ era: "legacy" }]);
    await o.c.actions("tracker", "");
    expect(o.w.seen.filter((x) => x.headers["mcp-protocol-version"] === MODERN)).toHaveLength(1);
  });

  it("resolves actions exclusively through the connected catalog app", async () => {
    const o = connections();
    await o.signIn();
    expect(o.c.signedIn()).toEqual([{ app: "tracker", name: "Tracker", logo: null, stamp: NOW.toISOString() }]);
    expect(await o.c.action("GMAIL_SEND_EMAIL")).toBeNull();
    const a = await o.c.action("tracker.list_issues") as SourceAction;
    expect(await o.c.run(a, { team: "x" })).toEqual({ ok: true, data: 'ran list_issues {"team":"x"}' });
  });
});
