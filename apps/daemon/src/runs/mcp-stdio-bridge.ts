// For agents that only start tool servers as a child process: a pipe from stdio to the run's Egg tool server.
// Run with `node`, with the server's address in EGG_MCP_URL (the environment, so the path token is not in `ps`).
// It forwards messages untouched and holds no state of its own.
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";

const url = process.env.EGG_MCP_URL;
if (!url) { process.stderr.write("EGG_MCP_URL is not set\n"); process.exit(2); }

const down = new StdioServerTransport();
const up = new StreamableHTTPClientTransport(new URL(url));

up.onmessage = (message: JSONRPCMessage) => {
  // The HTTP side must name the agreed protocol revision on every later request.
  const result = (message as { result?: { protocolVersion?: unknown } }).result;
  if (typeof result?.protocolVersion === "string") up.setProtocolVersion(result.protocolVersion);
  void down.send(message);
};
up.onerror = (e) => { process.stderr.write(`Opal tools: ${e.message}\n`); };

down.onmessage = (message: JSONRPCMessage) => {
  up.send(message).catch((e: Error) => {
    const id = (message as { id?: string | number }).id;
    if (id !== undefined && "method" in message) void down.send({ jsonrpc: "2.0", id, error: { code: -32603, message: e.message } });
  });
};
down.onclose = () => { void up.close().finally(() => process.exit(0)); };
process.stdin.on("end", () => down.onclose?.());

await up.start();
await down.start();
