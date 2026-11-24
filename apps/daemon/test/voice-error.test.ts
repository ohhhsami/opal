import { describe, expect, it } from "vitest";
import { voiceError } from "../src/voice/session.ts";

describe("why voice did not start", () => {
  it("says an account is out of credits, not a status number", () => {
    const body = JSON.stringify({ error: { message: "You have no credits remaining. Add credits to continue.", type: "insufficient_quota" } });
    expect(voiceError(429, body)).toBe("Your OpenAI account has no credits left. Add credits at platform.openai.com, then try again.");
  });
  it("points at the key when it is refused", () => {
    expect(voiceError(401, "{}")).toContain("key");
  });
  it("tells a rate limit from an empty account", () => {
    expect(voiceError(429, JSON.stringify({ error: { message: "Rate limit reached", code: "rate_limit_exceeded" } }))).toContain("Try again");
  });
  it("keeps one sentence of an unknown reason and never the raw JSON", () => {
    const out = voiceError(400, JSON.stringify({ error: { message: "Offer did not have an audio media section. More detail here." } }));
    expect(out).toBe("Voice did not start: Offer did not have an audio media section.");
    expect(voiceError(500, "<html>")).toBe("Voice did not start (500).");
  });
});
