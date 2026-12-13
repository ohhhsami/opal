import { describe, expect, it } from "vitest";
import { carried, frame, FRAME, linkCarries, linkJoins, unframe } from "../src/links.ts";

describe("what a private link carries", () => {
  it("carries Opal's own paths, with their query", () => {
    for (const path of ["/", "/?waiting=pr_1", "/assets/index.js", "/api/state", "/api/cloud/h_a/screen", "/api/walletish"]) expect(linkCarries(path), path).toBe(true);
  });
  it("never carries keys, the wallet, logins, setup or a terminal, however the path is spelled", () => {
    for (const path of ["/api/wallet", "/api/wallet/cards?x=1", "/api/logins", "/api/keys/anthropic", "/api/settings", "/api/heartbeat/apps", "/api/personal/priorities", "/api/setup", "/api/onboarding", "/api/account", "/api/cloud/setup", "/api/cloud/h_a/shell", "/api/terminal", "/api/chatgpt", "/api/claude",
      "//api/wallet", "/api//wallet", "/x/../api/wallet", "/api/%77allet", "/API/Wallet", "/api/./keys", "\\api\\wallet", "/api\\wallet", "api/wallet", "http://evil.example/", "//evil.example/", ""]) expect(linkCarries(path), path).toBe(false);
  });
  it("joins one socket only: a helper's screen", () => {
    expect(linkJoins("/api/cloud/h_a/screen")).toBe(true);
    expect(linkJoins("/api/cloud/h_a/screen?x=1")).toBe(true);
    for (const path of ["/api/cloud/h_a/shell", "/api/terminal", "/api/events", "//x/api/cloud/h_a/screen", "/api/cloud/h_a/screen/more"]) expect(linkJoins(path), path).toBe(false);
  });
});

describe("the tunnel's frames and headers", () => {
  it("frames bytes with their request and kind, and reads them back", () => {
    const framed = frame(70_000, FRAME.text, new Uint8Array([1, 2, 3]));
    expect(unframe(framed)).toEqual({ n: 70_000, kind: FRAME.text, payload: new Uint8Array([1, 2, 3]) });
    expect(unframe(framed.buffer)).toEqual({ n: 70_000, kind: FRAME.text, payload: new Uint8Array([1, 2, 3]) });
    expect(unframe(new Uint8Array(4))).toBeNull();
  });
  it("leaves behind what belongs to one hop or to the browser's session", () => {
    expect(carried([["Content-Type", "text/plain"], ["Cookie", "a=1"], ["Set-Cookie", "b=2"], ["Authorization", "Bearer x"], ["Host", "h"], ["Origin", "o"], ["CF-Connecting-IP", "1.2.3.4"], ["X-Forwarded-For", "1.2.3.4"], ["Sec-Fetch-Mode", "cors"], ["x-opal-via", "link"], ["Accept", "*/*"]]))
      .toEqual([["content-type", "text/plain"], ["accept", "*/*"]]);
  });
});
