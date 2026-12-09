// Kept agent programs (plan/58-kept-programs.md): fetched from a registry, checked, started, and gone back from.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Program } from "../src/programs/catalog.ts";
import { spec } from "../src/programs/npm.ts";
import { chosenFile, inUse, older, readState } from "../src/programs/store.ts";
import { checkProgram, goBack } from "../src/programs/update.ts";

const roots: string[] = [];
const temp = (): string => { const d = mkdtempSync(join(tmpdir(), "egg-programs-")); roots.push(d); return d; };
afterEach(() => { for (const d of roots.splice(0)) rmSync(d, { recursive: true, force: true }); });

/** A build whose program prints `says` when asked its version. */
function build(says: string): Buffer {
  const d = temp();
  mkdirSync(join(d, "package"), { recursive: true });
  writeFileSync(join(d, "package", "tool"), `#!/bin/sh\necho "${says} (Tool)"\n`);
  chmodSync(join(d, "package", "tool"), 0o755);
  execFileSync("tar", ["-czf", join(d, "b.tgz"), "-C", d, "package"]);
  return readFileSync(join(d, "b.tgz"));
}

/** A registry that offers `version`, whose build says `says`. */
function registry(version: string, says = version, shipped = "1.0.0"): { program: Program; get: (url: string) => Promise<Response>; asked: string[] } {
  const tgz = build(says);
  const integrity = `sha512-${createHash("sha512").update(tgz).digest("base64")}`;
  const asked: string[] = [];
  const get = async (url: string): Promise<Response> => {
    asked.push(url);
    if (url.endsWith("/tool/latest")) return Response.json({ version, optionalDependencies: { "tool-test-arm": `npm:tool@${version}-test` } });
    if (url.endsWith(`/tool/${version}-test`)) return Response.json({ dist: { tarball: "https://example.invalid/b.tgz", integrity } });
    if (url.endsWith("/b.tgz")) return new Response(new Uint8Array(tgz));
    return new Response("", { status: 404 });
  };
  const program: Program = {
    id: "claude", name: "Tool", source: { kind: "npm", pkg: "tool", tag: "latest" },
    build: () => "tool-test-arm", inside: () => join("package", "tool"), override: "EGG_TOOL_TEST_PATH",
    shipped: () => ({ file: "/shipped/tool", version: shipped }),
  };
  return { program, get, asked };
}
const at = { platform: "test", arch: "arm" };

describe("kept programs", () => {
  it("orders versions, a pre-release before its release", () => {
    expect(older("2.1.331", "2.1.337")).toBe(true);
    expect(older("2.1.337", "2.1.331")).toBe(false);
    expect(older("0.175.0-alpha.1", "0.175.0")).toBe(true);
    expect(older("1.0.0", "1.0.0")).toBe(false);
    expect(spec("@openai/codex-darwin-arm64", "npm:@openai/codex@0.175.0-darwin-arm64")).toEqual({ name: "@openai/codex", version: "0.175.0-darwin-arm64" });
  });

  it("fetches a newer version, checks it, and runs start it", async () => {
    const dir = temp();
    const { program, get } = registry("2.0.0");
    expect(chosenFile(program, dir)).toBeNull();
    expect(await checkProgram(program, { dir, get, ...at })).toMatchObject({ status: "new", version: "2.0.0" });
    expect(inUse(program, dir)).toMatchObject({ from: "kept", version: "2.0.0" });
    expect(existsSync(chosenFile(program, dir)!)).toBe(true);
    expect(await checkProgram(program, { dir, get, ...at })).toMatchObject({ status: "current" });
  });

  it("keeps the shipped one when it is as new", async () => {
    const dir = temp();
    const { program, get, asked } = registry("1.0.0");
    expect(await checkProgram(program, { dir, get, ...at })).toMatchObject({ status: "shipped" });
    expect(asked.some((u) => u.endsWith(".tgz"))).toBe(false);
    expect(inUse(program, dir)?.from).toBe("shipped");
  });

  it("refuses a download that does not match its checksum", async () => {
    const dir = temp();
    const { program, get } = registry("2.0.0");
    const wrong = async (url: string) => (url.endsWith("/b.tgz") ? new Response("not it") : get(url));
    expect(await checkProgram(program, { dir, get: wrong, ...at })).toMatchObject({ status: "failed" });
    expect(inUse(program, dir)?.from).toBe("shipped");
  });

  it("passes over a version that does not start as itself, and goes back one", async () => {
    const dir = temp();
    await checkProgram(registry("2.0.0").program, { dir, get: registry("2.0.0").get, ...at });
    const broken = registry("3.0.0", "nonsense");
    expect(await checkProgram(broken.program, { dir, get: broken.get, ...at })).toMatchObject({ status: "failed" });
    expect(inUse(broken.program, dir)?.version).toBe("2.0.0");
    expect(readState(dir).claude?.bad).toContain("3.0.0");

    const next = registry("4.0.0");
    await checkProgram(next.program, { dir, get: next.get, ...at });
    expect(inUse(next.program, dir)?.version).toBe("4.0.0");
    expect(goBack("claude", dir)).toBe(true);
    expect(readState(dir).claude?.version).toBe("2.0.0");
    expect(readState(dir).claude?.bad).toContain("4.0.0");
    expect(await checkProgram(next.program, { dir, get: next.get, ...at })).toMatchObject({ status: "failed", error: "Passed over" });
  });

  it("lets a name the owner gave win", () => {
    process.env.EGG_TOOL_TEST_PATH = "/mine/tool";
    try { expect(inUse(registry("2.0.0").program, temp())).toMatchObject({ from: "owner", file: "/mine/tool" }); }
    finally { delete process.env.EGG_TOOL_TEST_PATH; }
  });
});
