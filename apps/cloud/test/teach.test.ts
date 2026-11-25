import { Hatchling, lessonSteps, routineTask, Routine } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { teaching } from "../src/machine/teach.ts";
import { matchRoute } from "../src/routes.ts";
import { brief, rules } from "../src/run/brief.ts";
import { setMeta } from "../src/store/sql.ts";
import { at, memoryDb, pip } from "./db.ts";

const steps = lessonSteps([
  { act: "open", url: "https://example.com/prices?page=2" },
  { act: "fill", target: { role: "textbox", name: "Search", css: "#q" }, value: "bolts" },
  { act: "click", target: { role: "button", name: "Show prices", css: "#go" } },
  { act: "fill", target: { role: "textbox", name: "Password", css: "#pw" }, secret: true },
  { act: "nonsense" },
  { act: "scroll", y: 800 },
]);
const routine = Routine.parse({
  id: "r_prices", name: "Check prices", do: "Read today's prices and propose changes", when: [],
  dos: ["Use the North region"], donts: ["Place an order"], lesson: { at: "2026-11-25T20:00:00Z", steps },
});
const taughtPip: Hatchling = { ...pip, routines: [routine] };

describe("a taught routine", () => {
  it("gives each recorded step its plain words, and drops what is not a step", () => {
    expect(steps.map((s) => s.say)).toEqual(["Open example.com/prices", 'Type "bolts" in "Search"', 'Click "Show prices" button', 'Type the password in "Password"', "Scroll down the page"]);
  });

  it("asks the run to play the steps first and to take over only the step that fails", () => {
    const task = routineTask(routine);
    expect(task).toContain('Routine "Check prices": Read today\'s prices and propose changes');
    expect(task).toContain("Always:\n- Use the North region");
    expect(task).toContain("Never:\n- Place an order");
    expect(task).toContain('3. Click "Show prices" button');
    expect(task).toContain("run `egg-replay r_prices`");
    expect(task).toContain("egg-replay r_prices --from <the next step>");
  });

  it("leaves a routine that was never taught as it was", () => {
    expect(routineTask(Routine.parse({ id: "r_a", name: "Tidy", do: "Tidy now", steps: ["Find duplicates"], when: [] }))).toBe('Routine "Tidy": Tidy now\nSteps:\n1. Find duplicates');
  });

  it("is named in the brief, with the replay tool, only for a hatchling that was taught", () => {
    const input = { run: "run_a", task: routineTask(routine), now: at("2026-11-25T07:00:00Z"), digest: null, rejections: [], memory: "", vault: [] };
    expect(brief({ ...input, hatchling: taughtPip })).toContain("egg-replay <routine id> [--from N]");
    expect(brief({ ...input, hatchling: taughtPip })).toContain("Taught: r_prices (Check prices)");
    expect(brief({ ...input, hatchling: pip })).not.toContain("egg-replay <routine id>");
    expect(rules(pip)).toContain("You never type a password");
  });

  it("has its two routes", () => {
    expect(matchRoute("POST", "/h/h_prices/teach")?.name).toBe("teach");
    expect(matchRoute("GET", "/h/h_prices/teach")?.name).toBe("taught");
  });

  it("holds runs back while the lesson is on, and not for ever", () => {
    const sql = memoryDb();
    expect(teaching({ sql })).toBe(false);
    setMeta(sql, "teach", Date.now());
    expect(teaching({ sql })).toBe(true);
    expect(teaching({ sql }, Date.now() + 31 * 60_000)).toBe(false);
    setMeta(sql, "teach", null);
    expect(teaching({ sql })).toBe(false);
  });
});
