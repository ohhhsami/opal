// The agent programs Opal keeps up to date itself (plan/58-kept-programs.md). One entry each: where new versions
// come from, where the program sits in what is fetched, and the copy that ships inside Opal's folder, which is the
// floor: a kept copy older than it is never used. A new program is one more entry here. A program that is
// `optional` is fetched only while something wants it (computer use wants cua-driver, plan/59-computer-use.md).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

export type ProgramId = "claude" | "codex" | "cua-driver";
/**
 * Where new versions are published. An npm package whose per-computer builds are its optional dependencies, or a
 * GitHub repository whose releases carry one archive per computer, tagged `<prefix><version>`.
 */
export type Source =
  | { kind: "npm"; pkg: string; tag: string }
  | { kind: "github"; repo: string; prefix: string; asset: (version: string, build: string) => string };
export type Shipped = { file: string; version: string };

export type Program = {
  id: ProgramId;
  name: string;
  source: Source;
  /** The build for this computer: the optional dependency's name, or the archive's computer name. Null where none is made. */
  build: (platform: string, arch: string) => string | null;
  /** The program inside the fetched build, relative to the folder it was unpacked into. */
  inside: (platform: string, arch: string, version: string) => string;
  /** An environment variable naming a program the owner chose. It wins over any kept copy. */
  override: string;
  shipped: () => Shipped | null;
  /** Fetched only while wanted. */
  optional?: boolean;
  /** Set whenever Opal starts it, asking its version included. */
  env?: Record<string, string>;
};

const require = createRequire(import.meta.url);
const exe = (platform: string, name: string) => (platform === "win32" ? `${name}.exe` : name);
const version = (packageJson: string): string => (JSON.parse(readFileSync(packageJson, "utf8")) as { version: string }).version;

const TRIPLES: Record<string, string> = {
  "darwin-arm64": "aarch64-apple-darwin", "darwin-x64": "x86_64-apple-darwin",
  "linux-arm64": "aarch64-unknown-linux-musl", "linux-x64": "x86_64-unknown-linux-musl",
  "win32-arm64": "aarch64-pc-windows-msvc", "win32-x64": "x86_64-pc-windows-msvc",
};

export const CLAUDE: Program = {
  id: "claude",
  name: "Claude Code",
  source: { kind: "npm", pkg: "@anthropic-ai/claude-code", tag: "latest" },
  build: (platform, arch) => `@anthropic-ai/claude-code-${platform}-${arch}`,
  inside: (platform) => join("package", exe(platform, "claude")),
  override: "EGG_CLAUDE_PATH",
  shipped: () => {
    try {
      const sdk = require.resolve("@anthropic-ai/claude-agent-sdk");
      const file = createRequire(sdk).resolve(`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`);
      const pkg = JSON.parse(readFileSync(join(dirname(sdk), "package.json"), "utf8")) as { claudeCodeVersion?: string; version: string };
      return { file, version: pkg.claudeCodeVersion ?? "0" };
    } catch { return null; }
  },
};

export const CODEX: Program = {
  id: "codex",
  name: "Codex",
  source: { kind: "npm", pkg: "@openai/codex", tag: "latest" },
  build: (platform, arch) => (TRIPLES[`${platform}-${arch}`] ? `@openai/codex-${platform}-${arch}` : null),
  inside: (platform, arch) => join("package", "vendor", TRIPLES[`${platform}-${arch}`] ?? "none", "bin", exe(platform, "codex")),
  override: "CODEX_PATH",
  shipped: () => {
    try {
      const adapter = createRequire(require.resolve("@agentclientprotocol/codex-acp"));
      const pkg = adapter.resolve("@openai/codex/package.json");
      return { file: join(dirname(pkg), "bin", "codex.js"), version: version(pkg) };
    } catch { return null; }
  },
};

// trycua/cua's computer-use driver, MIT. Opal starts it itself (programs/computer.ts). Its own telemetry and update
// check are off: Opal keeps it current like the agents.
const CUA_BUILDS: Record<string, string> = { "darwin-arm64": "darwin-arm64", "darwin-x64": "darwin-x86_64", "linux-x64": "linux-x86_64-binary", "linux-arm64": "linux-arm64-binary" };
export const CUA_DRIVER: Program = {
  id: "cua-driver",
  name: "Computer use",
  source: { kind: "github", repo: "trycua/cua", prefix: "cua-driver-rs-v", asset: (v, build) => `cua-driver-rs-${v}-${build}.tar.gz` },
  build: (platform, arch) => CUA_BUILDS[`${platform}-${arch}`] ?? null,
  // The macOS archive holds a folder named after itself; the Linux one is flat.
  inside: (platform, arch, v) => (platform === "darwin" ? join(`cua-driver-rs-${v}-${CUA_BUILDS[`${platform}-${arch}`]}`, "cua-driver") : "cua-driver"),
  override: "EGG_CUA_DRIVER_PATH",
  shipped: () => null,
  optional: true,
  env: { DO_NOT_TRACK: "1", CUA_DRIVER_RS_UPDATE_CHECK: "false" },
};

export const PROGRAMS: Program[] = [CLAUDE, CODEX, CUA_DRIVER];
export const programOf = (id: string): Program | undefined => PROGRAMS.find((p) => p.id === id);
