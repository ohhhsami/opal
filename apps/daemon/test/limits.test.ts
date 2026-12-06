import { describe, expect, it } from "vitest";
import { limitOf, limitOfEvent, Limits, resetOf, saysLimit } from "../src/runs/limits.ts";

const now = new Date(2026, 11, 4, 10, 0);
const db = () => { const m = new Map<string, string>(); return { meta: (k: string) => m.get(k), setMeta: (k: string, v: string) => void m.set(k, v), all: <T,>() => [...m].filter(([k]) => k.startsWith("limit:")).map(([key, value]) => ({ key, value })) as T[] }; };

describe("model limits", () => {
  it("reads when a limit resets", () => {
    expect(resetOf("You've hit your limit · resets 5pm", now)).toEqual(new Date(2026, 11, 4, 17, 0));
    expect(resetOf("resets 9am", now)).toEqual(new Date(2026, 11, 5, 9, 0));
    expect(resetOf("hit your Fable limit · resets Dec 6 at 4am (Asia/Singapore)", now)).toEqual(new Date(2026, 11, 6, 4, 0));
    expect(resetOf("You've hit your usage limit. Try again in 3 hours.", now)).toEqual(new Date(2026, 11, 4, 13, 0));
    expect(resetOf("nothing here", now)).toBeNull();
  });
  it("reads Codex's limit from its reply, with the day it names", () => {
    // Codex said this as its reply and failed with "Internal error" (2026-12-06): the limit went unlearned.
    const said = "You\u2019ve hit your usage limit. Visit https://chatgpt.com/settings/usage to purchase more credits or try again at Dec 12th, 2026 12:31 PM.";
    expect(saysLimit(said)).toBe(true);
    expect(saysLimit("The rate limit table is saved.")).toBe(false);
    expect(resetOf(said, now)).toEqual(new Date(2026, 11, 12, 12, 31));
    expect(resetOf("try again at 9:05 AM", now)).toEqual(new Date(2026, 11, 5, 9, 5));
    expect(limitOf(said, "gpt-6.2-sol", now)).toEqual({ scope: "openai", until: new Date(2026, 11, 12, 12, 31).toISOString() });
  });
  it("tells a line's limit from a vendor's", () => {
    expect(limitOf("You've hit your Fable limit · resets 5pm", "claude-fable-5-2", now)?.scope).toBe("fable");
    expect(limitOf("You've hit your limit · resets 5pm", "claude-opus-5-5", now)?.scope).toBe("claude");
    expect(limitOf("You've hit your usage limit. Try again in 2 days.", "gpt-6.2-sol", now)?.scope).toBe("openai");
    expect(limitOf("Sign in first", "claude-opus-5-5", now)).toBeNull();
    expect(limitOfEvent({ status: "rejected", resetsAt: now.getTime() / 1000 + 60, rateLimitType: "seven_day_opus" }, now)).toEqual({ scope: "opus", until: new Date(now.getTime() + 60_000).toISOString() });
    expect(limitOfEvent({ status: "allowed_warning" }, now)).toBeNull();
  });
  it("holds a model until its limit or its vendor's resets", () => {
    let t = now;
    const limits = new Limits(db(), () => t);
    limits.met({ scope: "fable", until: new Date(2026, 11, 4, 17).toISOString() });
    expect(limits.until("claude-fable-5-2")).not.toBeNull();
    expect(limits.until("claude-opus-5-5")).toBeNull();
    limits.met({ scope: "openai", until: new Date(2026, 11, 4, 12).toISOString() });
    expect(limits.until("gpt-6-luna")).not.toBeNull();
    t = new Date(2026, 11, 4, 18);
    expect(limits.until("claude-fable-5-2")).toBeNull();
    expect(limits.list()).toEqual([]);
  });
});
