// The Egg tools as a Model Context Protocol server, for agents that are not driven inside Egg's own process.
// Streamable HTTP on loopback only, stateless: every request stands alone, and the unguessable path is both
// the only credential and what identifies the run.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { EggTool } from "./driver.ts";

/** The name agents see the server under, so a tool reads as `egg` + its own name. */
export const TOOL_SERVER = "egg";

export type ToolServer = { url: string; close(): Promise<void> };

function build(tools: EggTool[]): McpServer {
  const server = new McpServer({ name: TOOL_SERVER, version: "1" });
  for (const t of tools) {
    server.registerTool(t.name, { description: t.description, inputSchema: t.shape, annotations: { readOnlyHint: !!t.readOnly, openWorldHint: false } }, async (args) => {
      try { return { content: [{ type: "text" as const, text: await t.handler(args as Record<string, unknown>) }] }; }
      catch (e) { return { content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }], isError: true }; }
    });
  }
  return server;
}

function refuse(res: ServerResponse, status: number, message: string, headers: Record<string, string> = {}): void {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }));
}

const loopback = (origin: string): boolean => {
  try { return ["127.0.0.1", "localhost", "[::1]"].includes(new URL(origin).hostname); } catch { return false; }
};

export async function startToolServer(tools: EggTool[]): Promise<ToolServer> {
  const path = `/${randomBytes(32).toString("base64url")}`;
  const open = new Set<() => void>();
  let hosts: string[] = [];

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    // A page in a browser can reach loopback by pointing its own hostname at it. It cannot fake these two headers.
    if (!hosts.includes(req.headers.host ?? "")) return refuse(res, 403, "Forbidden host");
    if (req.headers.origin && !loopback(req.headers.origin)) return refuse(res, 403, "Forbidden origin");
    if (new URL(req.url ?? "/", "http://127.0.0.1").pathname !== path) return refuse(res, 404, "Not found");
    // Stateless: no session to open a listening stream for and none to delete.
    if (req.method !== "POST") return refuse(res, 405, "Method not allowed", { allow: "POST" });
    const server = build(tools);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    const done = () => { open.delete(done); void transport.close().catch(() => {}); void server.close().catch(() => {}); };
    open.add(done);
    res.on("close", done);
    await server.connect(transport);
    await transport.handleRequest(req, res);
  };

  const http = createServer((req, res) => {
    handle(req, res).catch(() => { if (res.headersSent) res.end(); else refuse(res, 500, "Internal error"); });
  });
  await new Promise<void>((resolve, reject) => { http.once("error", reject); http.listen(0, "127.0.0.1", () => { http.off("error", reject); resolve(); }); });
  http.on("error", () => undefined);
  const { port } = http.address() as AddressInfo;
  hosts = [`127.0.0.1:${port}`, `localhost:${port}`];

  return {
    url: `http://127.0.0.1:${port}${path}`,
    close: async () => {
      for (const done of [...open]) done();
      http.closeAllConnections();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    },
  };
}
