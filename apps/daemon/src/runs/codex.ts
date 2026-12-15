// Codex, through its ACP adapter. The adapter is a dependency, so a turn does not wait on npx. What Codex needs
// beyond the plain ACP driver: the mode that matches the owner's decision on CLI access, its web search set from
// the hatchling's internet scope, and a few lines on how the brief's names map to its own tools.
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { CODEX } from "../programs/catalog.ts";
import { chosenFile } from "../programs/store.ts";
import { AcpDriver } from "./acp.ts";
import { keyEnv } from "./by-key.ts";
import { codexSignedOut } from "./codex-sign-in.ts";
import type { DriveOptions } from "./driver.ts";

function adapter(): string {
  try { return `"${process.execPath}" "${createRequire(import.meta.url).resolve("@agentclientprotocol/codex-acp")}"`; }
  catch { return "npx -y @agentclientprotocol/codex-acp@2.12.1"; }
}

/** The adapter's own Codex, started by this Node. */
export const CODEX_COMMAND = adapter();

/** What Codex is started with for one run. */
export function codexEnv(o: Pick<DriveOptions, "web" | "evolutionTrial" | "textOnly">): Record<string, string> {
  let owner: Record<string, unknown> = {};
  try { owner = JSON.parse(process.env.CODEX_CONFIG ?? "{}") as Record<string, unknown>; } catch { /* not JSON: replaced */ }
  // Apps is the owner's connection list (E9). The CLI sign-in only supplies the model.
  const features = owner?.features;
  const kept = chosenFile(CODEX);
  return {
    // The owner gave hatchlings the CLI with their own computer permissions (file 13). Codex's default mode keeps
    // the network off and the worktree's git data, which lives outside the working folder, out of reach.
    INITIAL_AGENT_MODE: o.evolutionTrial || o.textOnly ? "read-only" : "agent-full-access",
    CODEX_CONFIG: JSON.stringify({ ...owner, features: { ...(features && typeof features === "object" ? features : {}), apps: false }, web_search: o.web === true ? "live" : "disabled" }),
    ...keyEnv("codex"),
    // The newest Codex Opal keeps (programs/store.ts). Unset, the adapter starts its own.
    ...(kept ? { CODEX_PATH: kept } : {}),
  };
}

const skillCache = new Map<string, string[]>();
/** One line per skill: its name, what it is for, where its SKILL.md is. */
function skillLines(dir: string): string[] {
  const cached = skillCache.get(dir);
  if (cached) return cached;
  const root = join(dir, "skills");
  let lines: string[] = [];
  try {
    lines = readdirSync(root).flatMap((name) => {
      const file = join(root, name, "SKILL.md");
      try {
        const head = readFileSync(file, "utf8").split("\n---")[0] ?? "";
        const about = /^description:\s*(.+)$/m.exec(head)?.[1]?.trim().replace(/^["']|["']$/g, "");
        return [`- ${name}${about ? `: ${about}` : ""} (${file})`];
      } catch { return []; }
    });
  } catch { /* no skills */ }
  skillCache.set(dir, lines);
  return lines;
}

/** Added to the brief: the brief is written in Claude's tool names. */
export function codexNotes(o: Pick<DriveOptions, "web" | "skills" | "tools"> & Partial<Pick<DriveOptions, "writes">>): string {
  const lines: string[] = [];
  if (o.tools.length) lines.push("Opal's tools are available on the egg MCP server.");
  if (o.writes) lines.push("Write and change files with apply_patch, never the shell: the user watches what apply_patch writes.");
  if (o.web === true) lines.push("WebSearch means your web search tool. WebFetch means reading the page with curl in the shell.");
  else if (Array.isArray(o.web) && o.web.length) lines.push(`WebFetch means reading the page with curl in the shell, only from ${o.web.join(", ")}.`);
  const skills = o.skills ? skillLines(o.skills) : [];
  if (skills.length) lines.push(`Skills: read a skill's SKILL.md before the work it covers.\n${skills.join("\n")}`);
  return lines.length ? `## In Codex\n\n${lines.join("\n")}` : "";
}

export const codexDriver = (command?: string | null): AcpDriver =>
  new AcpDriver(command ?? CODEX_COMMAND, "codex", { env: codexEnv, notes: codexNotes, ready: async () => (!keyEnv("codex").OPENAI_API_KEY && await codexSignedOut() ? "Codex is signed out" : null) });
