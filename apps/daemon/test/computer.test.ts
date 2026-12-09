// Computer use (plan/59-computer-use.md): cua-driver from GitHub releases, and its tools offered as Opal tools.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { answerOf, Computer, shapeOf } from "../src/computer/driver.ts";
import { CUA_DRIVER } from "../src/programs/catalog.ts";
import { integrityOf, newestRelease } from "../src/programs/github.ts";
import { inUse } from "../src/programs/store.ts";
import { checkProgram, checkPrograms } from "../src/programs/update.ts";

const roots: string[] = [];
const temp = (): string => { const d = mkdtempSync(join(tmpdir(), "egg-computer-")); roots.push(d); return d; };
afterEach(() => { for (const d of roots.splice(0)) rmSync(d, { recursive: true, force: true }); });

/** A release archive as cua-driver's Linux one is laid out: the program at the top. It says its version. */
function archive(version: string): Buffer {
  const d = temp();
  writeFileSync(join(d, "cua-driver"), `#!/bin/sh\necho "cua-driver ${version}"\n`);
  chmodSync(join(d, "cua-driver"), 0o755);
  execFileSync("tar", ["-czf", join(d, "a.tgz"), "-C", d, "cua-driver"]);
  return readFileSync(join(d, "a.tgz"));
}

function releases(version: string, digest?: string) {
  const tgz = archive(version);
  const sha = digest ?? `sha256:${createHash("sha256").update(tgz).digest("hex")}`;
  const name = `cua-driver-rs-${version}-linux-x86_64-binary.tar.gz`;
  const get = async (url: string): Promise<Response> => {
    if (url.includes("/releases?")) return Response.json([
      { tag_name: "cua-driver-rs-v9.9.9", draft: true, assets: [] },
      { tag_name: "lume-v1.0.0", draft: false, assets: [] },
      { tag_name: `cua-driver-rs-v${version}`, draft: false, prerelease: true, assets: [{ name, browser_download_url: `https://example.invalid/${name}`, digest: sha }] },
    ]);
    if (url.endsWith(name)) return new Response(new Uint8Array(tgz));
    return new Response("", { status: 404 });
  };
  return get;
}
const linux = { platform: "linux", arch: "x64" };

describe("computer use", () => {
  it("reads GitHub's checksum", () => {
    expect(integrityOf(`sha256:${"ab".repeat(32)}`)).toBe(`sha256-${Buffer.from("ab".repeat(32), "hex").toString("base64")}`);
    expect(integrityOf(null)).toBeNull();
  });

  it("takes the newest release with its prefix, never a draft", async () => {
    expect(await newestRelease(CUA_DRIVER, releases("0.73.7"), "linux", "x64")).toMatchObject({ version: "0.73.7" });
    await expect(newestRelease(CUA_DRIVER, releases("0.73.7"), "win32", "x64")).rejects.toThrow();
  });

  it("fetches cua-driver, checks it, and runs start it", async () => {
    const dir = temp();
    expect(await checkProgram(CUA_DRIVER, { dir, get: releases("0.73.7"), ...linux })).toMatchObject({ status: "new", version: "0.73.7" });
    expect(inUse(CUA_DRIVER, dir)).toMatchObject({ from: "kept", version: "0.73.7" });
  });

  it("refuses a release whose checksum is not its own", async () => {
    const dir = temp();
    expect(await checkProgram(CUA_DRIVER, { dir, get: releases("0.73.7", `sha256:${"00".repeat(32)}`), ...linux })).toMatchObject({ status: "failed" });
    expect(inUse(CUA_DRIVER, dir)).toBeNull();
  });

  it("leaves it alone until the owner wants it", async () => {
    const dir = temp();
    const get = releases("0.73.7");
    const quiet = async (url: string) => (url.includes("registry.npmjs.org") ? new Response("", { status: 404 }) : get(url));
    expect((await checkPrograms({ dir, get: quiet, ...linux })).map((c) => c.id)).not.toContain("cua-driver");
    expect((await checkPrograms({ dir, get: quiet, wants: () => true, ...linux })).find((c) => c.id === "cua-driver")).toMatchObject({ status: "new" });
  });

  it("turns a tool's JSON Schema into the shape Opal tools take", () => {
    const shape = shapeOf({ properties: { x: { type: "number" }, app: { type: "string" } }, required: ["x"] });
    const parsed = z.object(shape).parse({ x: 3 });
    expect(parsed).toEqual({ x: 3 });
    expect(() => z.object(shape).parse({ app: "Notes" })).toThrow();
  });

  it("answers with the text, shows the pictures, and throws an error", () => {
    const shown: string[] = [];
    expect(answerOf({ content: [{ type: "text", text: "Clicked" }, { type: "image", data: "aGk=", mimeType: "image/jpeg" }] }, (_b, mime) => shown.push(mime!))).toBe("Clicked");
    expect(shown).toEqual(["image/jpeg"]);
    expect(() => answerOf({ content: [{ type: "text", text: "No window" }], isError: true })).toThrow("No window");
  });

  it("offers a driver's tools as Opal tools, and calls through to it", async () => {
    // A stand-in driver: an MCP server with one tool to keep and one the agent has no business with.
    const d = temp();
    const server = join(d, "driver.mjs");
    const sdk = (p: string) => import.meta.resolve(`@modelcontextprotocol/sdk/${p}`);
    writeFileSync(server, `
      import { McpServer } from ${JSON.stringify(sdk("server/mcp.js"))};
      import { StdioServerTransport } from ${JSON.stringify(sdk("server/stdio.js"))};
      import { z } from ${JSON.stringify(import.meta.resolve("zod"))};
      const s = new McpServer({ name: "fake", version: "1" });
      s.registerTool("click", { description: "Click", inputSchema: { x: z.number(), y: z.number() } }, async ({ x, y }) => ({ content: [{ type: "text", text: "clicked " + x + "," + y }] }));
      s.registerTool("set_agent_cursor_style", { description: "Cursor" }, async () => ({ content: [] }));
      await s.connect(new StdioServerTransport());
    `);
    const launcher = join(d, "cua-driver");
    writeFileSync(launcher, `#!/bin/sh\nexec "${process.execPath}" "${server}"\n`);
    chmodSync(launcher, 0o755);
    const c = new Computer(() => true, () => launcher);
    try {
      const tools = await c.tools();
      expect(tools.map((t) => t.name)).toEqual(["computer_click"]);
      expect(await tools[0]!.handler({ x: 4, y: 5 })).toBe("clicked 4,5");
    } finally { await c.stop(); }
    expect(await new Computer(() => false, () => launcher).tools()).toEqual([]);
  });
});
