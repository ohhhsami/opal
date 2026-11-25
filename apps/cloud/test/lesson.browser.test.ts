// The machine's teaching scripts, against a real Chrome: the owner's clicks and typing become steps, the steps
// play back, and a step that no longer fits stops the playback there so the agent can take that one.
// It needs Chrome on this computer, so it runs only when asked: EGG_BROWSER_TEST=1 pnpm --filter @egg/cloud test
import { lessonSteps } from "@egg/schema";
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const CHROME = process.env.EGG_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const on = process.env.EGG_BROWSER_TEST === "1" && existsSync(CHROME);
const bin = join(dirname(fileURLToPath(import.meta.url)), "..", "container", "bin");
const PORT = 9333;

const PAGE = (extra = "") => `<!doctype html><title>Suppliers</title><body style="height:3000px">
<h1>Suppliers</h1>
<label>Search <input id="q" name="q"></label>
<label>Region <select id="region"><option>All</option><option>North</option><option>South</option></select></label>
<label><input type="checkbox" id="active"> Active only</label>
<input type="password" id="pw" aria-label="Password">
<button id="go" onclick="document.getElementById('ex').href = '/export?shown=' + q.value + '-' + region.value + '-' + active.checked">Show prices</button>
<a id="ex" href="/export">Export</a>
<p id="out"></p>${extra}</body>`;

describe.runIf(on)("teaching in a real browser", () => {
  let server: Server;
  let chrome: ChildProcess;
  let browser: Browser;
  let page: Page;
  let dir: string;
  let site: string;
  let broken = false;
  const env = () => ({ ...process.env, EGG_CDP: `http://127.0.0.1:${PORT}`, EGG_LESSONS: dir, EGG_FIND_MS: "1500", EGG_PLAYWRIGHT: dirname(dirname(createRequire(import.meta.url).resolve("playwright-core/package.json"))) });
  // Not spawnSync: the site under test is served from this process, which must stay free to answer.
  const replay = (...args: string[]) => new Promise<{ status: number | null; stdout: string; stderr: string }>((done) => {
    const child = spawn("node", [join(bin, "egg-lesson.mjs"), "replay", ...args], { env: env() });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("exit", (status) => done({ status, stdout, stderr }));
  });

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "egg-lesson-"));
    server = createServer((req, res) => {
      res.setHeader("content-type", "text/html");
      if (req.url?.startsWith("/export")) res.end("<title>Export</title><h1>Exported</h1>");
      else res.end(broken ? PAGE().replace("Show prices", "Display").replace('id="go"', 'id="display"') : PAGE());
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    site = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    chrome = spawn(CHROME, [`--user-data-dir=${join(dir, "profile")}`, `--remote-debugging-port=${PORT}`, "--headless=new", "--no-first-run", "--no-default-browser-check", "about:blank"], { stdio: "ignore" });
    for (let i = 0; i < 60; i++) {
      if (await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    page = browser.contexts()[0]!.pages()[0]!;
  }, 60_000);

  afterAll(async () => {
    await browser?.close().catch(() => undefined);
    chrome?.kill("SIGTERM");
    server?.close();
    await new Promise((r) => setTimeout(r, 500));
    rmSync(dir, { recursive: true, force: true });
  });

  it("notes what the owner does as steps, and never a password", async () => {
    const recorder = spawn("node", [join(bin, "egg-lesson.mjs"), "record"], { env: env(), stdio: "ignore" });
    const file = join(dir, "teach", "steps.json");
    for (let i = 0; i < 40 && !existsSync(file); i++) await new Promise((r) => setTimeout(r, 250));
    await new Promise((r) => setTimeout(r, 1500));
    // The owner, with a real pointer and keyboard.
    await page.goto(site);
    await new Promise((r) => setTimeout(r, 4500));
    await page.click("#q");
    await page.keyboard.type("bolts");
    await page.selectOption("#region", "North");
    await page.click("#active");
    await page.click("#pw");
    await page.keyboard.type("hunter2");
    await page.click("#go");
    await page.mouse.wheel(0, 900);
    await new Promise((r) => setTimeout(r, 1200));
    await page.mouse.wheel(0, -900);
    await new Promise((r) => setTimeout(r, 1200));
    await page.click("text=Export");
    await page.waitForURL("**/export**");
    await new Promise((r) => setTimeout(r, 500));
    recorder.kill("SIGTERM");
    await new Promise((r) => recorder.once("exit", r));

    const raw = JSON.parse(readFileSync(file, "utf8"));
    const steps = lessonSteps(raw);
    expect(steps.length).toBe(raw.length);
    expect(JSON.stringify(raw)).not.toContain("hunter2");
    expect(steps.map((s) => s.say)).toEqual([
      `Open ${new URL(site).host}`,
      'Type "bolts" in "Search"',
      'Choose "North" in "Region"',
      'Tick "Active only" checkbox',
      'Type the password in "Password"',
      'Click "Show prices" button',
      "Scroll to the top",
      'Click "Export" link',
    ]);
    mkdirSync(join(dir, "lessons"), { recursive: true });
    // The owner takes the password step out: the sign-in lasts in the browser's profile.
    writeFileSync(join(dir, "lessons", "r_prices.json"), JSON.stringify({ at: new Date().toISOString(), steps: steps.filter((s) => !s.secret) }));
    writeFileSync(join(dir, "lessons", "r_secret.json"), JSON.stringify({ at: new Date().toISOString(), steps }));
  }, 60_000);

  it("plays the steps back", async () => {
    await page.goto("about:blank");
    const done = await replay("r_prices");
    expect(done.stdout).toContain("All 7 steps done.");
    expect(done.status).toBe(0);
    expect(page.url()).toBe(`${site}/export?shown=bolts-North-true`);
  }, 60_000);

  it("stops at the step that no longer fits, and carries on after it", async () => {
    broken = true;
    await page.goto("about:blank");
    const stopped = await replay("r_prices");
    expect(stopped.status).toBe(3);
    expect(stopped.stdout).toContain('4. done: Tick "Active only" checkbox');
    expect(stopped.stdout).toContain('5. FAILED: Click "Show prices" button');
    expect(stopped.stdout).toContain("Why: it is not on the page");
    expect(stopped.stdout).toContain("egg-replay r_prices --from 6");
    // The agent does that one step its own way, then asks for the rest.
    await page.click("text=Display");
    const rest = await replay("r_prices", "--from", "6");
    expect(rest.stdout).toContain("All 7 steps done.");
    expect(page.url()).toBe(`${site}/export?shown=bolts-North-true`);
    broken = false;
  }, 60_000);

  it("leaves a password to the owner", async () => {
    await page.goto("about:blank");
    const stopped = await replay("r_secret");
    expect(stopped.status).toBe(3);
    expect(stopped.stdout).toContain("5. FAILED: Type the password");
    expect(stopped.stdout).toContain("only the owner types");
  }, 60_000);

  it("says so when a routine was never taught", async () => {
    const none = await replay("r_nothing");
    expect(none.status).toBe(2);
    expect(none.stderr).toContain("No lesson for r_nothing");
  });
});
