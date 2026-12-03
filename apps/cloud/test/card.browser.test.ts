// The program that types the owner's card into a checkout (plan/44-wallet.md), against a real Chrome: a form in the
// page, a provider's fields each in a frame from another origin, month and year as lists, and a page with no form.
// It needs Chrome on this computer, so it runs only when asked: EGG_BROWSER_TEST=1 pnpm --filter @egg/cloud test
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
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
const PORT = 9334;
// A published test number, not a real card.
const CARD = { number: "4242424242424242", month: "07", year: "2031", cvc: "987", name: "Sam Owner", postcode: "75011" };

/** A field that formats itself as it is typed, as payment providers' do: "4242 4242 ..." and "07 / 31". */
const FORMATS = `<script>
for (const el of document.querySelectorAll("[data-format]")) el.addEventListener("input", () => {
  const d = el.value.replace(/\\D/g, "");
  el.value = el.dataset.format === "card" ? d.slice(0, 16).replace(/(\\d{4})(?=\\d)/g, "$1 ") : d.length > 2 ? d.slice(0, 2) + " / " + d.slice(2, 4) : d;
});
</script>`;

const PAGES: Record<string, string> = {
  "/plain": `<title>Checkout</title><form>
    <input name="ship-name" autocomplete="name" value="Already Here">
    <input autocomplete="cc-name" name="ccname"><input autocomplete="cc-number" name="ccnumber"><input autocomplete="cc-exp" name="ccexp" placeholder="MM/YY">
    <input autocomplete="cc-csc" name="cvc"><input autocomplete="postal-code" name="zip"><button>Pay</button></form>`,
  "/split": `<title>Checkout</title><input name="email" value="sam@example.com"><input autocomplete="postal-code" name="ship-zip" value="10001">
    <iframe id="n" src="FRAME/number" width="300" height="60"></iframe><iframe id="e" src="FRAME/rest" width="300" height="60"></iframe>`,
  "/number": `<input name="cardnumber" autocomplete="cc-number" data-format="card" placeholder="Card number">${FORMATS}`,
  "/rest": `<input name="exp-date" autocomplete="cc-exp" data-format="exp" placeholder="MM / YY"><input name="cvc" autocomplete="cc-csc" placeholder="CVC">${FORMATS}`,
  "/lists": `<title>Checkout</title><label>Card number <input id="card_number" name="card_number"></label>
    <select name="exp_month"><option value="">Month</option>${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${String(i + 1).padStart(2, "0")}</option>`).join("")}</select>
    <select name="exp_year"><option value="">Year</option>${[2029, 2030, 2031, 2032].map((y) => `<option>${y}</option>`).join("")}</select>
    <input name="cvv">`,
  "/none": `<title>Basket</title><p>Two boxes</p><button>Checkout</button>`,
};

describe.runIf(on)("typing the card into a checkout in a real browser", () => {
  let server: Server;
  let chrome: ChildProcess;
  let browser: Browser;
  let page: Page;
  let dir: string;
  let site: string;
  let frames: string;
  const env = () => ({ ...process.env, EGG_CDP: `http://127.0.0.1:${PORT}`, EGG_PLAYWRIGHT: dirname(dirname(createRequire(import.meta.url).resolve("playwright-core/package.json"))) });
  const fill = (card: object = CARD) => new Promise<{ status: number | null; stdout: string; stderr: string; args: string[] }>((done) => {
    const args = [join(bin, "egg-card.mjs")];
    const child = spawn("node", args, { env: env() });
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("exit", (status) => done({ status, stdout, stderr, args }));
    child.stdin.end(JSON.stringify(card));
  });
  const value = (css: string, frame?: string) => (frame ? page.frameLocator(frame).locator(css) : page.locator(css)).inputValue();

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "egg-card-"));
    server = createServer((req, res) => {
      res.setHeader("content-type", "text/html");
      res.end((PAGES[req.url ?? ""] ?? "<p>Not here</p>").replace(/FRAME/g, frames));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    site = `http://127.0.0.1:${port}`;
    // Another origin, as a payment provider's frame is.
    frames = `http://localhost:${port}`;
    chrome = spawn(CHROME, [`--user-data-dir=${join(dir, "profile")}`, `--remote-debugging-port=${PORT}`, "--headless=new", "--no-first-run", "--no-default-browser-check", "--site-per-process", "about:blank"], { stdio: "ignore" });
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

  it("fills a plain form, and leaves a name that is already there", async () => {
    await page.goto(`${site}/plain`);
    const done = await fill();
    expect(done.status).toBe(0);
    expect(done.stdout.trim()).toBe("Filled: card number, expiry, security code, name on card, postcode");
    expect(done.stdout + done.stderr).not.toContain("4242");
    expect(await value("[name=ccnumber]")).toBe("4242424242424242");
    expect((await value("[name=ccexp]")).replace(/\D/g, "")).toBe("0731");
    expect(await value("[name=cvc]")).toBe("987");
    expect(await value("[name=ccname]")).toBe("Sam Owner");
    expect(await value("[name=ship-name]")).toBe("Already Here");
  }, 60_000);

  it("fills a provider's fields in frames from another origin, and leaves the delivery postcode", async () => {
    await page.goto(`${site}/split`);
    await page.frameLocator("#e").locator("[name=cvc]").waitFor();
    const done = await fill();
    expect(done.status).toBe(0);
    expect(done.stdout.trim()).toBe("Filled: card number, expiry, security code");
    expect(await value("[name=cardnumber]", "#n")).toBe("4242 4242 4242 4242");
    expect(await value("[name=exp-date]", "#e")).toBe("07 / 31");
    expect(await value("[name=cvc]", "#e")).toBe("987");
    expect(await value("[name=ship-zip]")).toBe("10001");
  }, 60_000);

  it("picks month and year from lists", async () => {
    await page.goto(`${site}/lists`);
    const done = await fill();
    expect(done.stdout.trim()).toBe("Filled: card number, expiry month, expiry year, security code");
    expect(await page.locator("[name=exp_month]").inputValue()).toBe("7");
    expect(await page.locator("[name=exp_year]").inputValue()).toBe("2031");
    expect(await value("[name=cvv]")).toBe("987");
  }, 60_000);

  it("says so when no page has a card form, and refuses a card that did not arrive whole", async () => {
    await page.goto(`${site}/none`);
    const none = await fill();
    expect(none.status).toBe(3);
    expect(none.stderr).toContain("No card form on the open pages");
    const broken = await fill({ number: "42" });
    expect(broken.status).toBe(1);
    expect(broken.stderr).toContain("not whole");
  }, 60_000);
});
