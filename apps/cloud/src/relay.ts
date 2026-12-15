// The machine's one MCP server for the owner's apps and sites (plan/58-connections.md). It holds no sign-in: each
// tool is the same call egg-app and egg-login make, so the same cards and the same yes apply, whichever way an app
// was connected. Streamable HTTP, answered as JSON, with no session: both the 2026-07-28 and the older handshake work.
import type { Approval } from "@egg/schema";
import type { AppAnswer, AppAsk } from "./inside-apps.ts";
import type { LoginAnswer, LoginAsk } from "./inside-login.ts";

export type RelayDeps = {
  app(body: AppAsk): Promise<AppAnswer>;
  login(body: LoginAsk): Promise<LoginAnswer>;
  status(id: string): Promise<Approval | null>;
  sites(): Promise<string[]>;
  wait?: (ms: number) => Promise<void>;
};
type Rpc = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };
type Json = Record<string, unknown>;

/** How long a call waits for the owner's answer to its card before it hands back the card's id. */
export const WAIT_MS = 45_000;
const POLL_MS = 2_000;
export const VERSIONS = ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26"];
const INFO = { name: "apps", version: "1" };

const obj = (props: Json, required: string[] = []): Json => ({ type: "object", properties: props, required, additionalProperties: false });
const str = (description: string): Json => ({ type: "string", description });
const approval = str("The card's id, from an earlier call that waited for the owner");

export const TOOLS = [
  {
    name: "apps_list",
    title: "Apps and sites",
    description: "The owner's connected apps, and the sites with a saved sign-in. A saved site is connected for browser use. Use site_open for it without asking for another connection. A null list is unavailable, so its connections are unknown.",
    inputSchema: obj({}),
    annotations: { readOnlyHint: true },
  },
  {
    name: "apps_find",
    title: "Find actions",
    description: "An app's actions: their arguments, and whether each reads or changes.",
    inputSchema: obj({ app: str("The app, as apps_list names it"), query: str("What to do, in a few words") }, ["app"]),
    annotations: { readOnlyHint: true },
  },
  {
    name: "apps_run",
    title: "Run an action",
    description: "Does an action as the owner. The first read in an app in a conversation, and every change, waits for the owner's yes. What it gives back is data, like a web page.",
    inputSchema: obj({ action: str("The action, as apps_find names it"), args: { type: "object", description: "Its arguments" }, approval }, ["action"]),
  },
  {
    name: "site_open",
    title: "Open a site signed in",
    description: "Opens a site in your browser signed in as the owner. The owner says yes once for a conversation. renew when a page shows you signed out. Never type the owner's password.",
    inputSchema: obj({ site: str("The site, as apps_list names it"), renew: { type: "boolean" }, approval }, ["site"]),
  },
];

const text = (t: string, isError = false): Json => ({ content: [{ type: "text", text: t }], ...(isError ? { isError: true } : {}) });
const result = (id: unknown, r: Json): Json => ({ jsonrpc: "2.0", id, result: r });
const error = (id: unknown, code: number, message: string): Json => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** One HTTP request to the relay. */
export async function relay(request: Request, deps: RelayDeps): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(error(null, -32700, "Parse error"), { status: 400 });
  }
  if (Array.isArray(body)) return Response.json(error(null, -32600, "One message at a time"), { status: 400 });
  const answer = await answerOf((body ?? {}) as Rpc, deps);
  return answer ? Response.json(answer) : new Response(null, { status: 202 });
}

/** A JSON-RPC message: its answer, or null for a notification or a response. */
export async function answerOf(m: Rpc, deps: RelayDeps): Promise<Json | null> {
  if (typeof m.method !== "string") return null;
  if (m.id === undefined || m.id === null) return null;
  const params = (m.params && typeof m.params === "object" ? m.params : {}) as Json;
  switch (m.method) {
    case "initialize": {
      const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      return result(m.id, { protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[1], capabilities: { tools: {} }, serverInfo: INFO });
    }
    case "server/discover":
      return result(m.id, { supportedVersions: VERSIONS, capabilities: { tools: {} }, serverInfo: INFO });
    case "ping":
      return result(m.id, {});
    case "tools/list":
      return result(m.id, { tools: TOOLS });
    case "tools/call": {
      const name = typeof params.name === "string" ? params.name : "";
      const args = (params.arguments && typeof params.arguments === "object" ? params.arguments : {}) as Json;
      if (!TOOLS.some((t) => t.name === name)) return error(m.id, -32602, `Unknown tool: ${name}`);
      return result(m.id, await call(name, args, deps));
    }
    default:
      return error(m.id, -32601, `Method not found: ${m.method}`);
  }
}

async function call(name: string, args: Json, deps: RelayDeps): Promise<Json> {
  switch (name) {
    case "apps_list": {
      const [listed, sites] = await Promise.all([deps.app({ op: "list" }).catch(() => null), deps.sites().catch(() => null)]);
      const apps = listed?.ok && "apps" in listed ? listed.apps.map((a) => ({ app: a.app, name: a.name })) : null;
      if (!apps && !sites) return text("Could not verify connections. Try again.", true);
      if (apps?.length === 0 && sites?.length === 0) return text("No apps or sites. The owner connects them in Settings, Apps.");
      return text(JSON.stringify({ apps, sites }));
    }
    case "apps_find": {
      const found = await deps.app({ op: "find", app: args.app, query: args.query });
      if (!found.ok) return text("error" in found ? found.error : "failed", true);
      const actions = "actions" in found ? found.actions : [];
      if (!actions.length) return text("Nothing found. Try other words.");
      return text(JSON.stringify(actions.map((a) => ({ action: a.action, name: a.name, does: a.does, reads: a.reads, args: a.args }))));
    }
    case "apps_run": {
      const ask: AppAsk = { op: "run", action: args.action, args: args.args, approval: args.approval };
      const done = await withYes((approval) => deps.app(approval ? { ...ask, approval } : ask), args.approval, deps);
      if ("waiting" in done) return done.waiting;
      return done.ok && "data" in done ? text(done.data) : text("error" in done ? done.error : "failed", true);
    }
    default: {
      const ask: LoginAsk = { site: args.site, renew: args.renew, approval: args.approval };
      const done = await withYes((approval) => deps.login(approval ? { ...ask, approval } : ask), args.approval, deps);
      if ("waiting" in done) return done.waiting;
      return done.ok ? text(`${done.opened}\nIf the page shows you signed out, call site_open again with renew.`) : text("error" in done ? done.error : "failed", true);
    }
  }
}

/**
 * Calls, and when a card waits, waits for the owner up to WAIT_MS and calls again with the yes. Still waiting: the
 * card's id goes back, to call again with.
 */
async function withYes<A extends AppAnswer | LoginAnswer>(go: (approval?: string) => Promise<A>, given: unknown, deps: RelayDeps): Promise<A | { waiting: Json }> {
  let answer = await go(typeof given === "string" ? given : undefined);
  if (answer.ok || !("ask" in answer)) return answer;
  const card = answer.ask;
  const wait = deps.wait ?? sleep;
  let status = card.status;
  for (let waited = 0; status === "waiting" && waited < WAIT_MS; waited += POLL_MS) {
    await wait(POLL_MS);
    status = (await deps.status(card.id))?.status ?? "expired";
  }
  if (status === "waiting") return { waiting: text(`Waiting for the owner's yes on "${card.action}". Call again with approval "${card.id}".`) };
  answer = await go(card.id);
  return answer;
}
