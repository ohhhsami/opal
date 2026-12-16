import { SESSION_MAX } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { hostMatches, injectVault, isPageVisit, mayReach, parseHosts, vaultNamesIn } from "../src/net/policy.ts";
import { UsageMeter, countTokens, usageOfJson } from "../src/net/usage.ts";
import { VaultName, VaultPut, deleteEntry, listEntries, putEntry, sealedFor } from "../src/store/vault.ts";
import { open, seal } from "../src/vault-crypto.ts";
import { at, memoryDb } from "./db.ts";

const base = parseHosts("registry.npmjs.org, *.githubusercontent.com ,");

describe("allow list", () => {
  it("matches a host, its subdomains, and star patterns", () => {
    expect(hostMatches("example.com", "example.com")).toBe(true);
    expect(hostMatches("example.com", "api.Example.com")).toBe(true);
    expect(hostMatches("example.com", "notexample.com")).toBe(false);
    expect(hostMatches("example.com", "example.com.evil.net")).toBe(false);
    expect(hostMatches("*.githubusercontent.com", "raw.githubusercontent.com")).toBe(true);
    expect(hostMatches("*.githubusercontent.com", "githubusercontent.com")).toBe(false);
    expect(hostMatches("", "example.com")).toBe(false);
  });

  it("lets a machine without internet reach only the install hosts", () => {
    expect(mayReach("registry.npmjs.org", false, base)).toEqual({ allow: true, why: "base" });
    expect(mayReach("example.com", false, base)).toEqual({ allow: false });
  });

  it("limits a listed scope to its hosts, and opens everything for true", () => {
    expect(mayReach("shop.example.com", ["example.com"], base)).toEqual({ allow: true, why: "scope" });
    expect(mayReach("evil.net", ["example.com"], base)).toEqual({ allow: false });
    expect(mayReach("evil.net", [], base)).toEqual({ allow: false });
    expect(mayReach("anything.net", true, base)).toEqual({ allow: true, why: "scope" });
  });

  it("tells a page visit from what a page pulls in", () => {
    expect(isPageVisit(new Request("https://example.com/a", { headers: { accept: "text/html,application/xhtml+xml" } }))).toBe(true);
    expect(isPageVisit(new Request("https://example.com/a.js", { headers: { accept: "*/*" } }))).toBe(false);
    expect(isPageVisit(new Request("https://example.com/a", { method: "POST", headers: { accept: "text/html" } }))).toBe(false);
  });
});

describe("vault", () => {
  const secrets = [{ name: "GITHUB", value: "ghp_real", hosts: ["api.github.com"] }];

  it("swaps a placeholder for the value only at the host the secret is bound to", () => {
    const headers = new Headers({ authorization: "Bearer {{vault:GITHUB}}", accept: "application/json" });
    expect(vaultNamesIn(headers)).toEqual(["GITHUB"]);
    const sent = injectVault(headers, "api.github.com", secrets);
    expect(sent.headers.get("authorization")).toBe("Bearer ghp_real");
    expect(sent).toMatchObject({ used: ["GITHUB"], refused: [] });
    expect(headers.get("authorization")).toBe("Bearer {{vault:GITHUB}}");
  });

  it("refuses to send a secret anywhere else", () => {
    const headers = new Headers({ authorization: "Bearer {{vault:GITHUB}}", "x-other": "{{vault:MISSING}}" });
    const sent = injectVault(headers, "evil.net", secrets);
    expect(sent.refused.sort()).toEqual(["GITHUB", "MISSING"]);
    expect(sent.used).toEqual([]);
    expect([...sent.headers.values()].join(" ")).not.toContain("ghp_real");
  });

  it("seals values so the store never holds them, and opens them only under the same name and key", async () => {
    const sealed = await seal("vault-key", "GITHUB", "ghp_real");
    expect(JSON.stringify(sealed)).not.toContain("ghp_real");
    expect(await open("vault-key", "GITHUB", sealed)).toBe("ghp_real");
    expect(await open("other-key", "GITHUB", sealed)).toBeNull();
    expect(await open("vault-key", "OTHER", sealed)).toBeNull();
    expect((await seal("vault-key", "GITHUB", "ghp_real")).ct).not.toBe(sealed.ct);
  });

  it("round-trips a saved sign-in at the session size limit", async () => {
    const value = "s".repeat(SESSION_MAX);
    const sealed = await seal("vault-key", "login:mail.google.com", value);
    expect(await open("vault-key", "login:mail.google.com", sealed)).toBe(value);
  });

  it("lists names and hosts, never values", async () => {
    const sql = memoryDb();
    putEntry(sql, "GITHUB", ["API.github.com"], await seal("k", "GITHUB", "ghp_real"), at("2026-11-24T07:00:00Z"));
    putEntry(sql, "STRIPE", ["api.stripe.com"], await seal("k", "STRIPE", "sk_real"), at("2026-11-24T07:00:00Z"));
    expect(listEntries(sql)).toEqual([{ name: "GITHUB", hosts: ["api.github.com"] }, { name: "STRIPE", hosts: ["api.stripe.com"] }]);
    expect(JSON.stringify(sql.exec(`SELECT * FROM vault`))).not.toMatch(/ghp_real|sk_real/);
    expect(sealedFor(sql, "api.github.com", ["GITHUB", "STRIPE"]).map((e) => e.name)).toEqual(["GITHUB"]);
    expect(sealedFor(sql, "api.github.com", ["STRIPE"])).toEqual([]);
    expect(deleteEntry(sql, "GITHUB")).toBe(true);
    expect(deleteEntry(sql, "GITHUB")).toBe(false);
  });

  it("only accepts a secret bound to named hosts", () => {
    expect(VaultPut.safeParse({ value: "x", hosts: ["api.github.com", "*.example.com"] }).success).toBe(true);
    for (const hosts of [[], ["*"], ["*.com/"], ["https://api.github.com"], ["localhost"]]) expect(VaultPut.safeParse({ value: "x", hosts }).success, String(hosts)).toBe(false);
    expect(VaultPut.safeParse({ value: "", hosts: ["a.com"] }).success).toBe(false);
    expect(VaultName.safeParse("GITHUB_TOKEN").success).toBe(true);
    expect(VaultName.safeParse("bad name}}").success).toBe(false);
  });
});

describe("token count", () => {
  const stream = [
    `event: message_start\ndata: {"type":"message_start","message":{"id":"m","usage":{"input_tokens":120,"cache_creation_input_tokens":2000,"cache_read_input_tokens":9000,"output_tokens":1}}}\n\n`,
    `event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"the \\"usage\\" word in text"}}\n\n`,
    `event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":350}}\n\n`,
    `event: message_stop\ndata: {"type":"message_stop"}\n\n`,
  ].join("");

  it("counts a streamed reply: new input, cache writes and output, not cache reads", () => {
    const meter = new UsageMeter();
    meter.push(stream);
    expect(meter.total).toBe(120 + 2000 + 350);
  });

  it("gives the same count however the stream is cut into chunks", () => {
    for (const size of [1, 7, 64, 1000]) {
      const meter = new UsageMeter();
      for (let i = 0; i < stream.length; i += size) meter.push(stream.slice(i, i + size));
      expect(meter.total, `chunks of ${size}`).toBe(2470);
    }
  });

  it("counts a whole JSON reply, and nothing for an error body", () => {
    expect(usageOfJson(JSON.stringify({ usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 400 } }))).toBe(15);
    expect(usageOfJson(`{"type":"error"}`)).toBe(0);
    expect(usageOfJson("<html>")).toBe(0);
    expect(countTokens({ input_tokens: null })).toBe(0);
  });
});
