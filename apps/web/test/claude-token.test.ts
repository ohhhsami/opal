import { describe, expect, it } from "vitest";
import { isClaudeToken, tokenIn } from "../src/claude-token.ts";

const token = `sk-ant-oat01-${"Ab3_-".repeat(19)}`;

describe("a Claude subscription token on a terminal's screen", () => {
  // What `claude setup-token` shows when it is done, as lines of a screen.
  const screen = (shown: string[]) => ["  Long-lived authentication token created", "", "  Your OAuth token (valid for 1 year):", ...shown, "", "  Store this token securely. You won't be able to see it again.", "  Use this token by setting: export CLAUDE_CODE_OAUTH_TOKEN=<token>"];

  it("is found on a line of its own", () => {
    expect(tokenIn(screen([`  ${token}`]))).toBe(token);
  });
  it("is put back together when the screen was too narrow for it", () => {
    expect(tokenIn(screen([`  ${token.slice(0, 60)}`, `  ${token.slice(60, 90)}`, `  ${token.slice(90)}`]))).toBe(token);
  });
  it("is not made up from a screen that does not show one", () => {
    expect(tokenIn(screen([]))).toBeNull();
    expect(tokenIn(["Opening browser to sign in", "Paste code here if prompted >"])).toBeNull();
    expect(tokenIn(["sk-ant-oat01-short"])).toBeNull();
  });
  it("knows the shape of one, however it was copied", () => {
    expect(isClaudeToken(`${token.slice(0, 50)}\n  ${token.slice(50)} `)).toBe(true);
    expect(isClaudeToken("sk-ant-api03-not-a-subscription-token-but-an-api-key-of-similar-length")).toBe(false);
  });
});
