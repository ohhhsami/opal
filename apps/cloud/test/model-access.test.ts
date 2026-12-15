import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { CHECK_SIGN_INS, SIGN_IN, thinksWith } from "../src/machine/sign-in.ts";

describe("the cloud computer's model access", () => {
  it("keeps the chosen payment method when both are available", () => {
    for (const agent of ["codex", "claude"] as const) {
      const signed = ["claude", "codex"] as const;
      const shared = ["openai", "anthropic", "claude-token"];
      expect(thinksWith(agent, signed, shared, "key")).toEqual({ agent, by: "key" });
      expect(thinksWith(agent, signed, shared, "subscription")).toEqual({ agent, by: "sign-in" });
      expect(thinksWith(agent, signed, [], "key")).toEqual({ agent, by: "nothing" });
    }
    expect(thinksWith("codex", ["claude"], ["openai", "claude-token"], "subscription")).toEqual({ agent: "codex", by: "nothing" });
    expect(thinksWith("claude", [], ["anthropic", "claude-token"], "subscription")).toEqual({ agent: "claude", by: "token" });
  });

  it("checks the CLI method inside the machine, even if both credentials files exist", () => {
    const run = (codex: string, claude: string) => execFileSync("bash", ["-c", `
      CODEX_API_KEY=dummy ANTHROPIC_API_KEY=dummy
      CODEX_STATUS="$1" CLAUDE_STATUS="$2"
      timeout() { shift; "$@"; }
      codex() { test -z "$CODEX_API_KEY" && echo "$CODEX_STATUS" >&2; }
      claude() { test -z "$ANTHROPIC_API_KEY" && echo "$CLAUDE_STATUS"; }
      ${CHECK_SIGN_INS.replace(SIGN_IN.codex.proof, "package.json").replace(SIGN_IN.claude.proof, "package.json")}
    `, "test", codex, JSON.stringify({ loggedIn: true, authMethod: claude })], { encoding: "utf8" });
    expect(run("Logged in using an API key - sk-***", "console")).toBe("");
    expect(run("Logged in using ChatGPT", "claude.ai")).toBe("codex\nclaude\n");
  });
});
