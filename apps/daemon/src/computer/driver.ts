// Computer use on this computer (plan/55-computer-use.md). Opal's daemon starts cua-driver itself, outside the runs'
// sandbox, and offers its tools to Opal's own runs as Opal tools, so Claude and Codex get the same hands with no
// rule of their own. On a Mac it runs in-process (`--direct`): macOS asks about Accessibility and Screen Recording
// for the app that started Opal, which is Opal.app, or Terminal in staging. One driver serves every run.
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { z } from "zod";
import { CUA_DRIVER } from "../programs/catalog.ts";
import { inUse, programsHome } from "../programs/store.ts";
import type { EggTool } from "../runs/driver.ts";

/** Its tools are offered with this in front of their name. */
export const PREFIX = "computer_";
const START_MS = 30_000;
const CALL_MS = 2 * 60_000;
// The cursor's look, the driver's own settings and its self-checks are not the agent's business.
const SKIP = /cursor|config|health|agent_display|capture_binding|pixel_route|px_frame|pointer_guard/;
const LABELS: Record<string, string> = {
  list_apps: "looking at the apps", list_windows: "looking at the windows", get_window_state: "looking at a window",
  launch_app: "opening an app", click: "clicking", double_click: "clicking", right_click: "clicking", drag: "dragging",
  scroll: "scrolling", type_text: "typing", press_key: "pressing a key", hotkey: "pressing keys", set_value: "filling in a field",
  zoom: "looking closer", screenshot: "looking at the screen",
};

type Listed = { name: string; description?: string; inputSchema?: { properties?: Record<string, unknown>; required?: string[] }; annotations?: { readOnlyHint?: boolean } };
type Part = { type: string; text?: string; data?: string; mimeType?: string };

/** A tool's JSON Schema as the shape Opal tools take. A property Zod cannot read is taken as it comes. */
export function shapeOf(schema: Listed["inputSchema"]): Record<string, z.ZodType> {
  const required = new Set(schema?.required ?? []);
  return Object.fromEntries(Object.entries(schema?.properties ?? {}).map(([key, value]) => {
    let type: z.ZodType;
    try { type = z.fromJSONSchema(value as never); } catch { type = z.unknown(); }
    return [key, required.has(key) ? type : type.optional()];
  }));
}

/** What a tool answered, as an Opal tool answers: its text, with its pictures shown. An error is thrown. */
export function answerOf(result: { content?: unknown; isError?: boolean }, showImage?: (img: Buffer, mime?: string) => void): string {
  const parts = (Array.isArray(result.content) ? result.content : []) as Part[];
  for (const p of parts) if (p.type === "image" && p.data) showImage?.(Buffer.from(p.data, "base64"), p.mimeType);
  const text = parts.filter((p) => p.type === "text" && p.text).map((p) => p.text).join("\n") || (parts.some((p) => p.type === "image") ? "Shown." : "Done.");
  if (result.isError) throw new Error(text);
  return text;
}

export type Allowed = { accessibility: boolean; screen: boolean };

export class Computer {
  private client: Promise<{ client: Client; tools: Listed[] }> | null = null;
  /** What macOS allows Opal.app, as the app last said. Null where nobody has said (staging, or not a Mac). */
  allowed: Allowed | null = null;

  private on: () => boolean;
  private file: () => string | null;
  constructor(on: () => boolean, file: () => string | null = () => inUse(CUA_DRIVER)?.file ?? null) { this.on = on; this.file = file; }

  /** On, and the driver is here to start. */
  ready(): boolean { return this.on() && !!this.file(); }

  private start(): Promise<{ client: Client; tools: Listed[] }> {
    this.client ??= (async () => {
      const file = this.file();
      if (!file) throw new Error("Computer use is still being fetched");
      const home = programsHome();
      const transport = new StdioClientTransport({
        command: file,
        args: process.platform === "darwin" ? ["mcp", "--direct"] : ["mcp"],
        env: { ...(process.env as Record<string, string>), ...CUA_DRIVER.env, ...(home ? { CUA_DRIVER_RS_HOME: join(home, "cua-driver-home") } : {}) },
        stderr: "ignore",
      });
      const client = new Client({ name: "opal", version: "1" });
      transport.onclose = () => { this.client = null; };
      await client.connect(transport, { timeout: START_MS });
      const { tools } = await client.listTools(undefined, { timeout: START_MS });
      return { client, tools: tools as Listed[] };
    })().catch((e) => { this.client = null; throw e; });
    return this.client;
  }

  /** The driver's tools as Opal tools. None while off or not yet fetched; a driver that will not start says so once. */
  async tools(): Promise<EggTool[]> {
    if (!this.ready()) return [];
    const { tools } = await this.start();
    return tools.filter((t) => !SKIP.test(t.name)).map((t): EggTool => ({
      name: `${PREFIX}${t.name}`,
      description: t.description ?? t.name,
      shape: shapeOf(t.inputSchema),
      readOnly: !!t.annotations?.readOnlyHint,
      label: () => LABELS[t.name] ?? "using the computer",
      handler: async (args, showImage) => {
        const { client } = await this.start();
        return answerOf(await client.callTool({ name: t.name, arguments: args }, undefined, { timeout: CALL_MS }) as never, showImage);
      },
    }));
  }

  /** The app says what macOS allows. A new yes takes effect only in a driver started after it. */
  setAllowed(next: Allowed): void {
    const more = !this.allowed || (next.accessibility && !this.allowed.accessibility) || (next.screen && !this.allowed.screen);
    this.allowed = next;
    if (more) void this.stop();
  }

  async stop(): Promise<void> {
    const was = this.client;
    this.client = null;
    if (was) await was.then(({ client }) => client.close()).catch(() => undefined);
  }
}
