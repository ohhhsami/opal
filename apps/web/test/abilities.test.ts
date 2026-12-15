import { describe, expect, it } from "vitest";
import { claudeFree, planOf, rolesOf } from "../src/onboarding/abilities.ts";
import type { SetupState } from "../src/onboarding/state.ts";
import { refuse, refusedLive } from "../src/stage/voice-fallback.ts";

const base: SetupState = { step: 0, model: "claude", claude: { installed: true, signIn: { how: "subscription", plan: "Pro" } }, chatgpt: { installed: true, signedIn: false, plan: null }, ears: "local", openai: false, anthropic: false, cloud: false, workspace: null, name: null };
const role = (s: SetupState, id: string, o: Parameters<typeof rolesOf>[1] = {}) => rolesOf(s, o).find((r) => r.id === id);
const off = (s: SetupState, id: string, o: Parameters<typeof rolesOf>[1] = {}) => Object.fromEntries(role(s, id, o)!.choices.map((c) => [c.id, c.off ?? null]));

describe("who does what, set before Voice", () => {
  it("names the plan, and warns when its limits are small", () => {
    expect(planOf(base)).toBe("Claude Pro");
    const go = { ...base, model: "chatgpt" as const, chatgpt: { installed: true, signedIn: true, plan: "Go" } };
    expect(role(go, "think")).toMatchObject({ value: "chatgpt", note: "ChatGPT Go", warn: "Small limits" });
    expect(role({ ...go, chatgpt: { ...go.chatgpt, plan: "Pro" } }, "think")?.warn).toBeUndefined();
    expect(planOf({ ...base, model: "console" })).toBe("Paid by use");
  });

  it("offers only the ways of thinking signed in on this Mac", () => {
    expect(off(base, "think")).toEqual({ claude: null, chatgpt: "Not signed in", console: "No key" });
    const free = { ...base, claude: { installed: true, signIn: { how: "subscription" as const, plan: "Free" } } };
    expect(claudeFree(free)).toBe(true);
    expect(claudeFree(base)).toBe(false);
    expect(off(free, "think").claude).toBe("Not on Free");
    const keyed = { ...base, model: "console" as const, anthropic: true, claude: { installed: true, signIn: null } };
    expect(off(keyed, "think")).toMatchObject({ console: null, claude: "Not signed in" });
    expect(off({ ...base, openai: true }, "think")).toMatchObject({ console: null });
    expect(role({ ...base, model: "console", openai: true }, "cloud")).toMatchObject({ value: "openai", note: "Key for all" });
    expect(role(keyed, "cloud")).toMatchObject({ value: "anthropic" });
  });

  it("moves to the other maker at a limit only when it is signed in and allowed", () => {
    expect(role(base, "limit")).toMatchObject({ value: "wait" });
    expect(off(base, "limit").other).toBe("Not signed in");
    const both = { ...base, chatgpt: { installed: true, signedIn: true, plan: "Plus" } };
    expect(role(both, "limit")).toMatchObject({ value: "other", choices: [{ label: "ChatGPT" }, { label: "Wait" }] });
    expect(role(both, "limit", { otherBrain: false })?.value).toBe("wait");
    expect(role({ ...both, model: "chatgpt" }, "limit")?.choices[0].label).toBe("Claude");
    expect(role({ ...base, model: "console" }, "limit")).toBeUndefined();
  });

  it("runs the cloud computer on the chosen maker unless set", () => {
    expect(role(base, "cloud")).toMatchObject({ value: "claude", note: "One token for all" });
    expect(role({ ...base, model: "chatgpt" }, "cloud")).toMatchObject({ value: "chatgpt", note: "Codex CLI sign-in per computer" });
    expect(role(base, "cloud", { cloudAgent: "codex" })?.value).toBe("chatgpt");
    const both = { ...base, model: "chatgpt" as const, openai: true };
    expect(role(both, "cloud")?.value).toBe("chatgpt");
    expect(role(both, "cloud", { cloudAgent: "codex", cloudAccess: "key" })?.value).toBe("openai");
  });

  it("reports image support on ChatGPT Pro independently of voice and the thinking model", () => {
    const chatgpt = { installed: true, signedIn: true, plan: "Pro", images: true, live: false };
    const pro = { ...base, model: "chatgpt" as const, chatgpt };
    expect(role(pro, "pictures")).toMatchObject({ value: "Available", choices: [] });
    expect(off(pro, "voice").live).toBe("Needs an OpenAI key");
    expect(role({ ...base, chatgpt }, "pictures")?.value).toBe("Available");
    expect(role({ ...pro, chatgpt: { ...chatgpt, signedIn: false } }, "pictures")?.value).toBe("Unavailable");
    expect(role({ ...pro, chatgpt: { ...chatgpt, images: false, live: true } }, "pictures")?.value).toBe("Unavailable");
  });

  it("opens both with an OpenAI key, and talks live with a sign-in that opens it", () => {
    expect(role(base, "pictures")).toMatchObject({ label: "Image generation", value: "Unavailable", choices: [] });
    expect(off(base, "voice")).toEqual({ local: null, live: "Needs an OpenAI key" });
    expect(role({ ...base, ears: "live" }, "voice")?.value).toBe("local");
    const keyed = { ...base, openai: true, ears: "live" as const };
    expect(role(keyed, "pictures")).toMatchObject({ label: "Image generation", value: "Available", choices: [] });
    expect(role(keyed, "voice")).toMatchObject({ value: "live" });
    expect(off(keyed, "voice").live).toBeNull();
    // A ChatGPT sign-in that opens live voice needs no key.
    const plan = { ...base, ears: "live" as const, chatgpt: { installed: true, signedIn: true, plan: "Plus", live: true } };
    expect(role(plan, "voice")).toMatchObject({ value: "live" });
    expect(off(plan, "voice").live).toBeNull();
  });
});
describe("when live voice cannot open", () => {
  it("falls back for OpenAI's refusals, not the microphone or the network", () => {
    expect(refusedLive(new Error("Your OpenAI account has no credits left. Add credits at platform.openai.com."))).toBe(true);
    expect(refusedLive(new Error("Add an OpenAI key in settings to talk by voice"))).toBe(true);
    expect(refusedLive(Object.assign(new Error("OpenAI"), { name: "NotAllowedError" }))).toBe(false);
    expect(refusedLive(new Error("voice session did not start"))).toBe(false);
    expect(refuse(new Error("OpenAI did not accept the key. Check it in settings."))).toBe("OpenAI did not accept the key. Check it in settings. On this Mac instead.");
    expect(refuse(new Error("Add an OpenAI key in settings to talk by voice"))).toBe("Add an OpenAI key in settings to talk by voice. On this Mac instead.");
  });
});
