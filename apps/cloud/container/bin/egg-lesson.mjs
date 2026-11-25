#!/usr/bin/env node
// Teaching, inside a hatchling's machine. Both halves attach to the Chromium on its desktop, as the agent's
// browser tools do, so the owner sees every step on the screen.
//   egg-lesson.mjs record                   notes what the owner does into steps.json, until it is stopped
//   egg-lesson.mjs replay <routine> [--from N]
//       plays a routine's taught steps with Playwright. It stops at the first step it cannot do, says which and
//       why, and exits 3: the agent does that one step itself, then asks for the rest with --from.
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const CDP = process.env.EGG_CDP ?? "http://127.0.0.1:9222";
const DIR = process.env.EGG_LESSONS ?? "/workspace/.egg";
const MAX_STEPS = 60;
/** How long a step may look for what it acts on. */
const FIND_MS = Number(process.env.EGG_FIND_MS ?? 8000);

/** Playwright is installed for every program on the machine, beside the agent's browser tools. */
function playwright() {
  const roots = [process.env.EGG_PLAYWRIGHT, join(dirname(process.execPath), "..", "lib", "node_modules"), "/usr/local/lib/node_modules", "/usr/lib/node_modules"].filter(Boolean);
  for (const root of roots) {
    try { return createRequire(join(root, "_"))("playwright-core"); } catch { /* Try the next place. */ }
  }
  throw new Error("playwright-core is not installed on this machine");
}

async function attach() {
  const browser = await playwright().chromium.connectOverCDP(CDP, { timeout: 15_000 });
  const context = browser.contexts()[0];
  if (!context) throw new Error("the browser has no window");
  return { browser, context };
}

const real = (url) => /^https?:/.test(url);

// Recording

async function record() {
  const file = join(DIR, "teach", "steps.json");
  mkdirSync(dirname(file), { recursive: true });
  const steps = [];
  const save = () => { writeFileSync(`${file}.tmp`, JSON.stringify(steps)); renameSync(`${file}.tmp`, file); };
  save();
  const { browser, context } = await attach();
  /** When the owner last did something, and when a page was last opened by its address. */
  let acted = 0;
  let opened = 0;

  const add = (step, page) => {
    const last = steps.at(-1);
    // The lesson starts where the owner was when they began.
    if (!steps.length && step.act !== "open" && page && real(page.url())) steps.push({ act: "open", url: page.url() });
    if (last && step.act === "scroll" && last.act === "scroll") steps[steps.length - 1] = step;
    else if (last && step.act === "fill" && last.act === "fill" && last.target?.css === step.target?.css) steps[steps.length - 1] = step;
    else if (steps.length < MAX_STEPS) steps.push(step);
    save();
  };

  await context.exposeBinding("__eggTeach", ({ page }, raw) => {
    try {
      const step = JSON.parse(String(raw));
      acted = Date.now();
      add(step, page);
    } catch { /* Not a step. */ }
  });

  const watch = (page) => {
    page.on("framenavigated", (frame) => {
      if (frame !== page.mainFrame() || !real(frame.url())) return;
      const now = Date.now();
      // A page that follows a click or Enter is what that step does. Only an address the owner went to is a step.
      if (now - acted < 4000) return;
      const last = steps.at(-1);
      // A site that sends the browser on elsewhere: the lesson keeps where it ended up.
      if (last?.act === "open" && now - opened < 3000) { last.url = frame.url(); save(); } else add({ act: "open", url: frame.url() }, null);
      opened = now;
    });
  };
  const script = readFileSync(join(here, "lesson-page.js"), "utf8");
  await context.addInitScript(script);
  context.on("page", watch);
  for (const page of context.pages()) {
    watch(page);
    await page.evaluate(script).catch(() => undefined);
  }
  const stop = () => { save(); void browser.close().catch(() => undefined).finally(() => process.exit(0)); };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  browser.on("disconnected", () => process.exit(0));
}

// Playing back

/** The ways to find what a step acts on, the most telling first. */
function candidates(page, t) {
  const found = [];
  if (t.role && t.role !== "generic" && t.name) found.push(page.getByRole(t.role, { name: t.name, exact: true }));
  if (t.label) found.push(page.getByLabel(t.label, { exact: true }));
  if (t.placeholder) found.push(page.getByPlaceholder(t.placeholder, { exact: true }));
  if (t.testId) found.push(page.locator(`[data-testid="${t.testId.replace(/"/g, '\\"')}"]`));
  if (t.text) found.push(page.getByText(t.text, { exact: true }));
  if (t.css) found.push(page.locator(t.css));
  return found;
}

/** The one thing on the page a step means. Several that fit as well is a failure: a wrong click is worse than asking. */
async function find(page, target) {
  if (!target) throw new Error("the step does not say what to act on");
  const deadline = Date.now() + FIND_MS;
  let several = false;
  for (;;) {
    several = false;
    for (const locator of candidates(page, target)) {
      const count = await locator.count().catch(() => 0);
      if (count === 1 && (await locator.isVisible().catch(() => false))) return locator;
      if (count > 1) several = true;
    }
    if (Date.now() > deadline) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(several ? "several things on the page fit, and none is clearly the one" : "it is not on the page");
}

async function play(page, step) {
  const quick = { timeout: FIND_MS };
  switch (step.act) {
    case "open": await page.goto(step.url, { waitUntil: "domcontentloaded", timeout: 45_000 }); return;
    case "click": await (await find(page, step.target)).click(quick); return;
    case "fill":
      if (step.secret) throw new Error("it is a password, which only the owner types. Ask with egg-approve for them to take over the screen");
      await (await find(page, step.target)).fill(step.value ?? "", quick);
      return;
    case "press":
      if (step.target) await (await find(page, step.target)).press(step.value ?? "Enter", quick);
      else await page.keyboard.press(step.value ?? "Enter");
      return;
    case "select": await (await find(page, step.target)).selectOption({ label: step.value ?? "" }, quick); return;
    case "check": await (await find(page, step.target)).setChecked(step.value !== "off", quick); return;
    case "scroll": await page.evaluate((y) => window.scrollTo({ top: y }), step.y ?? 0); return;
    default: throw new Error(`unknown kind of step: ${step.act}`);
  }
}

async function replay(routine, from) {
  if (!/^r_[a-z0-9_]{1,32}$/.test(routine ?? "")) fail("usage: egg-replay <routine id> [--from N]", 2);
  let lesson;
  try { lesson = JSON.parse(readFileSync(join(DIR, "lessons", `${routine}.json`), "utf8")); } catch { fail(`No lesson for ${routine}. The owner has not taught this routine.`, 2); }
  const steps = lesson.steps ?? [];
  if (from < 1 || from > steps.length + 1) fail(`--from must be between 1 and ${steps.length + 1}`, 2);
  const { browser, context } = await attach();
  // From the start it takes the first tab, the one the browser tools use. Carrying on, the newest: where the agent got to.
  let page = (from > 1 ? context.pages().at(-1) : context.pages()[0]) ?? (await context.newPage());
  context.on("page", (opened) => { page = opened; });
  const where = async () => `Page: ${await page.title().catch(() => "")} ${page.url()}`.trim();
  const log = join(DIR, "teach", "replay.log");
  mkdirSync(dirname(log), { recursive: true });
  for (let i = from - 1; i < steps.length; i++) {
    const step = steps[i];
    try {
      await play(page, step);
      // A click may open the next page. Give it a moment to arrive before the next step looks for something.
      if (step.act === "click" || step.act === "press") await page.waitForLoadState("domcontentloaded", { timeout: 10_000 }).catch(() => undefined);
      console.log(`${i + 1}. done: ${step.say}`);
    } catch (cause) {
      const why = String(cause?.message ?? cause).split("\n")[0].slice(0, 240);
      console.log(`${i + 1}. FAILED: ${step.say}\nWhy: ${why}\n${await where()}`);
      console.log(i + 1 < steps.length
        ? `Do step ${i + 1} yourself with the browser tools, judging by what the page shows. Then run: egg-replay ${routine} --from ${i + 2}`
        : `Do step ${i + 1} yourself with the browser tools, judging by what the page shows. It is the last one.`);
      appendFileSync(log, `${new Date().toISOString()} ${routine} step ${i + 1} failed: ${why}\n`);
      await browser.close().catch(() => undefined);
      process.exit(3);
    }
  }
  console.log(`All ${steps.length} steps done. ${await where()}`);
  await browser.close().catch(() => undefined);
  process.exit(0);
}

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

const [mode, ...rest] = process.argv.slice(2);
try {
  if (mode === "record") await record();
  else if (mode === "replay") {
    const at = rest.indexOf("--from");
    const from = at === -1 ? 1 : Number(rest[at + 1]) || 1;
    await replay(rest.find((arg, i) => !arg.startsWith("--") && (at === -1 || i !== at + 1)), from);
  } else fail("usage: egg-lesson.mjs record | replay <routine> [--from N]", 2);
} catch (cause) {
  fail(`egg-lesson: ${String(cause?.message ?? cause).split("\n")[0]}`);
}
