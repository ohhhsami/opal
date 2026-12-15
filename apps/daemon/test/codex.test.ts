import type { RunEvent } from "@egg/schema";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AcpDriver } from "../src/runs/acp.ts";
import { draftsOf } from "../src/runs/acp-drafts.ts";
import { CODEX_COMMAND, codexDriver, codexEnv, codexNotes } from "../src/runs/codex.ts";
import type { DriveOptions, EggTool } from "../src/runs/driver.ts";
import { Services } from "../src/services.ts";

const AGENT = fileURLToPath(new URL("./fixtures/fake-acp-agent.ts", import.meta.url));
const card: EggTool = { name: "card", description: "Draws a card.", shape: { kind: z.string(), title: z.string() }, label: () => "drawing", handler: async () => "drawn" };

function run(flags: string, over: Partial<DriveOptions> = {}) {
  const cwd = join(mkdtempSync(join(tmpdir(), "egg-codex-")), "work");
  mkdirSync(cwd);
  const events: RunEvent[] = [];
  const options: DriveOptions = { run: "run_1", cwd, brief: "You are a hatchling.", prompt: "DIFF", tools: [card], signal: new AbortController().signal, onEvent: (e) => events.push(e), writes: true, network: [], sandbox: false, maxTokens: 1_000_000, ...over };
  const driver = new AcpDriver(`"${process.execPath}" "${AGENT}" ${flags}`, "codex", { env: codexEnv, notes: codexNotes });
  const report = () => JSON.parse(events.flatMap((e) => (e.type === "text_delta" && e.text.startsWith("REPORT ") ? [e.text.slice(7)] : []))[0] ?? "null");
  return { driver, options, events, report };
}

describe("Codex", () => {
  it("is the installed adapter, started by this Node, unless the owner names a command", async () => {
    expect(CODEX_COMMAND).toContain(process.execPath);
    expect(CODEX_COMMAND).toContain("codex-acp");
    const picked = Services.driverFor({ egg: null, agent: "codex", models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "", speak: "" }, sandbox: true } as never);
    expect(picked.name).toBe("codex");
    expect(await picked.available()).toEqual({ ok: true, detail: "codex over ACP" });
    expect(await codexDriver("no-such-codex").available()).toEqual({ ok: false, detail: "codex is not installed" });
  });

  it("runs in full access, with web search only for the whole web, keeping the owner's own config", () => {
    expect(codexEnv({ web: true })).toEqual({ INITIAL_AGENT_MODE: "agent-full-access", CODEX_CONFIG: '{"features":{"apps":false},"web_search":"live"}' });
    expect(JSON.parse(codexEnv({ web: ["example.com"] }).CODEX_CONFIG!)).toEqual({ features: { apps: false }, web_search: "disabled" });
    const before = process.env.CODEX_CONFIG;
    process.env.CODEX_CONFIG = '{"model":"x","features":{"apps":true,"other":true},"web_search":"live"}';
    try { expect(JSON.parse(codexEnv({}).CODEX_CONFIG!)).toEqual({ model: "x", features: { apps: false, other: true }, web_search: "disabled" }); }
    finally { if (before === undefined) delete process.env.CODEX_CONFIG; else process.env.CODEX_CONFIG = before; }
  });

  it("can find the Opal capability guide without loading it into every prompt", () => {
    const skills = fileURLToPath(new URL("../skills", import.meta.url));
    const notes = codexNotes({ tools: [], skills });
    expect(notes).toContain("- opal-capabilities: Explain what Opal");
    expect(notes).toContain(join(skills, "skills", "opal-capabilities", "SKILL.md"));
    expect(notes).not.toContain("## Match the request to a feature");
  });

  it("is told how the brief's names map to its tools, and where each skill is", () => {
    const skills = mkdtempSync(join(tmpdir(), "egg-skills-"));
    mkdirSync(join(skills, "skills", "tidy-data"), { recursive: true });
    writeFileSync(join(skills, "skills", "tidy-data", "SKILL.md"), "---\nname: tidy-data\ndescription: Finds duplicates.\n---\nBody");
    const notes = codexNotes({ tools: [card], web: true, skills });
    expect(notes).toContain("egg MCP server");
    expect(notes).not.toContain("apply_patch");
    expect(codexNotes({ tools: [], writes: true })).toContain("apply_patch, never the shell");
    expect(notes).toContain("WebSearch means your web search tool");
    expect(notes).toContain(`- tidy-data: Finds duplicates. (${join(skills, "skills", "tidy-data", "SKILL.md")})`);
    expect(codexNotes({ tools: [], web: ["a.com"] })).toBe("## In Codex\n\nWebFetch means reading the page with curl in the shell, only from a.com.");
    expect(codexNotes({ tools: [] })).toBe("");
  });

  it("turns diffs into whole writes and edits, inside the folder only, and never a deletion", () => {
    const inside = (p: string) => (p.startsWith("/w/") ? p.slice(2) : null);
    expect(draftsOf({ content: [
      { type: "diff", path: "/w/pages/a.json", oldText: null, newText: "{}" },
      { type: "diff", path: "/w/pages/b.json", oldText: "x", newText: "y" },
      { type: "diff", path: "/w/pages/b.json", oldText: "p", newText: "q" },
      { type: "diff", path: "/w/pages/c.json", oldText: "{}", newText: "", _meta: { kind: "delete" } },
      { type: "diff", path: "/elsewhere/d.json", oldText: null, newText: "{}" },
      { type: "content", content: { type: "text", text: "hi" } },
    ] }, inside)).toEqual([
      { path: "pages/a.json", name: "Write", input: { file_path: "pages/a.json", content: "{}" } },
      { path: "pages/b.json", name: "MultiEdit", input: { file_path: "pages/b.json", edits: [{ old_string: "x", new_string: "y" }, { old_string: "p", new_string: "q" }] } },
    ]);
  });

  it("drives a turn: its environment, the notes in the system prompt, drafts, a card placeholder and the least effort", async () => {
    const t = run("--system --effort", { effort: "low", web: true });
    const result = await t.driver.drive(t.options);
    expect(result).toMatchObject({ ok: true });
    const r = t.report();
    expect(r.mode).toBe("agent-full-access");
    expect(JSON.parse(r.config)).toMatchObject({ web_search: "live" });
    expect(r.system).toContain("You are a hatchling.");
    expect(r.system).toContain("## In Codex");
    expect(r.configured).toEqual([{ configId: "reasoning_effort", value: "low" }]);

    const writes = t.events.filter((e) => e.type === "tool_use" && (e.name === "Write" || e.name === "MultiEdit"));
    expect(writes).toEqual([
      expect.objectContaining({ name: "Write", input: { file_path: "pages/p_new.json", content: '{"id":"p_new","title":"New"}' }, label: "writing p_new" }),
      expect.objectContaining({ name: "MultiEdit", input: { file_path: "pages/p_old.json", edits: [{ old_string: '"title":"Old"', new_string: '"title":"Older"' }, { old_string: '"icon":"a"', new_string: '"icon":"b"' }] } }),
    ]);
    expect(t.events).toContainEqual(expect.objectContaining({ type: "tool_start", name: "Write", hint: { path: "pages/p_new.json", text: '{"id":"p_new","title":"New"}' } }));
    const placeholder = t.events.findIndex((e) => e.type === "tool_start" && e.name === "mcp__egg__card");
    expect(t.events[placeholder]).toMatchObject({ id: "t_card", hint: { kind: "note", title: "Plan" } });
    expect(placeholder).toBeLessThan(t.events.findIndex((e) => e.type === "tool_use" && e.id === "t_card"));
    // The page reads an Egg tool's target from its arguments, so they come bare, as from Claude.
    expect(t.events).toContainEqual(expect.objectContaining({ type: "tool_use", id: "t_card", name: "mcp__egg__card", input: { kind: "note", title: "Plan" } }));
  });

  it("reuses a chat adapter while each turn gets fresh tools, and starts cold after an idle crash", async () => {
    const { options, driver } = run("--resume --close", { prompt: "PING", keepWarm: true });
    try {
      const first = await driver.drive(options);
      expect(first.ok).toBe(true);
      const a = JSON.parse(first.text);
      const next = { ...options, resume: first.session, tools: [{ ...card, handler: async () => "second turn" }] };
      const second = await driver.drive(next);
      expect(second.ok).toBe(true);
      const b = JSON.parse(second.text);
      expect(b).toMatchObject({ pid: a.pid, reply: "second turn", resumed: true });
      expect(b.server.url).not.toBe(a.server.url);
      await expect(fetch(a.server.url)).rejects.toThrow();
      process.kill(a.pid, "SIGTERM");
      await expect.poll(() => { try { process.kill(a.pid, 0); return true; } catch { return false; } }).toBe(false);
      const third = await driver.drive(next);
      expect(third.ok).toBe(true);
      expect(JSON.parse(third.text).pid).not.toBe(a.pid);
    } finally { await driver.close(); }
  });

  it("keeps the adapter ready for two hours after each successful chat turn", async () => {
    const { options, driver } = run("--resume --close", { prompt: "PING", keepWarm: true });
    const twoHours = 2 * 60 * 60 * 1000;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const first = await driver.drive(options);
      expect(first.ok).toBe(true);
      const pid = JSON.parse(first.text).pid;
      const next = { ...options, resume: first.session };
      for (let i = 0; i < 2; i++) {
        vi.advanceTimersByTime(twoHours - 1);
        const followup = await driver.drive(next);
        expect(followup.ok).toBe(true);
        expect(JSON.parse(followup.text).pid).toBe(pid);
      }
      vi.advanceTimersByTime(twoHours);
      vi.useRealTimers();
      const expired = await driver.drive(next);
      expect(expired.ok).toBe(true);
      expect(JSON.parse(expired.text).pid).not.toBe(pid);
      expect(expired.session).toBe(first.session);
    } finally { vi.useRealTimers(); await driver.close(); }
  });

  it("recovers the same conversation if a warm process dies during setup", async () => {
    const { options, driver } = run("--resume --close --crash-on-resume", { prompt: "PING", keepWarm: true });
    try {
      const first = await driver.drive(options);
      expect(first.ok).toBe(true);
      const second = await driver.drive({ ...options, resume: first.session });
      expect(second).toMatchObject({ ok: true, session: first.session });
      expect(JSON.parse(second.text)).toMatchObject({ resumed: true, reply: "drawn" });
      expect(JSON.parse(second.text).pid).not.toBe(JSON.parse(first.text).pid);
    } finally { await driver.close(); }
  });

  it("leaves the effort alone when none is asked", async () => {
    const t = run("--effort");
    await t.driver.drive(t.options);
    expect(t.report().configured).toEqual([]);
  });

  it("asks a build for the most thinking offered, and sets it again on a resumed session", async () => {
    const t = run("--effort", { effort: "high" });
    expect(await t.driver.drive(t.options)).toMatchObject({ ok: true });
    expect(t.report().configured).toEqual([{ configId: "reasoning_effort", value: "xhigh" }]);
    const r = run("--effort --resume", { effort: "low", resume: "s_9" });
    expect(await r.driver.drive(r.options)).toMatchObject({ ok: true });
    expect(r.report().configured).toEqual([{ configId: "reasoning_effort", value: "low" }]);
  });
});
