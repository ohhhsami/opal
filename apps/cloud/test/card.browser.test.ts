// The program that types the owner's card into a checkout (plan/44-wallet.md), against a real Chrome: a form in the
// page, a provider's fields each in a frame from another origin, month and year as lists, fields that only the words
// beside them name, a form with no box for the code, a page with no form, the look before the owner is asked, one
// expiry over two boxes, and a part typed into the box that is clicked into, on a page that names nothing.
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
  // A shop's own form in a frame: names that say nothing, no placeholder, the words in a plain element above each box.
  "/worded": `<title>Checkout</title><h2>Add a new card</h2><input name="q" aria-label="Search"><iframe id="c" src="FRAME/words" width="420" height="320"></iframe>`,
  "/words": `<div class="row"><div>Card number</div><input name="f1"></div><div class="row"><div>Name on card</div><input name="f2"></div>
    <div style="display:flex"><div><div>Expiry (MM/YY)</div><input name="f3"></div><div><div>CVV</div><input name="f4" type="password"></div></div><button>Save</button>`,
  "/labelled": `<title>Checkout</title><form><p><label for="a">Card number</label><input id="a" name="f1"></p><p><label for="b">Name on card</label><input id="b" name="f2"></p>
    <p><label for="c">Expiry (MM/YY)</label><input id="c" name="f3"></p><p><label for="d">CVV</label><input id="d" name="f4"></p></form>`,
  // Words that are not labels above the form, and the labels in a row of their own above the boxes.
  "/rows": `<title>Checkout</title><p>Enter your card number and the name on card below.</p><input name="q" aria-label="Search">
    <table><tr><th>Card Holder Name</th><th>Card No.</th></tr><tr><td><input name="f1"></td><td><input name="f2"></td></tr>
    <tr><th>Valid thru</th><th>Security code <span>*</span></th></tr><tr><td><input name="f3"></td><td><input name="f4"></td></tr></table>`,
  // A label that floats after its box, one with a long hint inside it, and a field inside a shadow root.
  "/shapes": `<title>Checkout</title><div><input name="f1" data-format="card"><span>Card number</span></div>
    <label>Expiry date <small>The month and the year on the front of your card, as MM/YY</small><input name="f2" data-format="exp"></label>
    <div id="code"></div><script>document.getElementById("code").attachShadow({ mode: "open" }).innerHTML = "<div><span>Security code</span><input name='f3'></div>";</script>${FORMATS}`,
  "/codeless": `<title>Checkout</title><div><div>Card number</div><input name="f1"></div><div><div>Expiry date</div><input name="f2"></div><div><div>Phone</div><input name="f3"></div>`,
  "/short": `<title>Checkout</title><div><div>Card number</div><input name="f1" maxlength="4"></div><div><div>CVV</div><input name="f2"></div>`,
  "/other": `<title>Basket</title><input name="q" placeholder="Search"><label>Email <input name="email"></label>
    <div><div>Gift card number</div><input name="gift"></div><div><div>Your card number ends 4242</div></div><button>Checkout</button>`,
  // One "Expiry" over a box for the month and a box for the year, as boxes and as lists.
  "/mmyy": `<title>Checkout</title><div><div>Card number</div><input name="f1"></div><div><div>Expiry</div><input name="f2" maxlength="2"><span>/</span><input name="f3" maxlength="2"></div><div><div>CVV</div><input name="f4" maxlength="4"></div>`,
  "/twolists": `<title>Checkout</title><div><div>Card number</div><input name="f1"></div><div><div>Expiration</div>
    <select name="a"><option value="">--</option>${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${String(i + 1).padStart(2, "0")}</option>`).join("")}</select>
    <select name="b"><option value="">--</option>${[29, 30, 31, 32].map((y) => `<option value="20${y}">${y}</option>`).join("")}</select></div><div><div>CVV</div><input name="f4"></div>`,
  // Nothing a program can read names these boxes: pictures stand where the words would. A person, or a run, sees which is which.
  "/bare": `<title>Pay</title><input name="q" placeholder="Search"><p><img alt="" width="20" height="20"><input name="a"></p><p><input name="b" maxlength="2"><input name="c" maxlength="2"></p><p><input name="d" type="password"></p>
    <label>Email <input name="mail" type="email"></label><div id="deep"></div><script>document.getElementById("deep").attachShadow({ mode: "open" }).innerHTML = "<input name='s'>";</script>`,
  "/outer": `<title>Pay</title><input name="top"><iframe id="in" src="FRAME/bare" width="420" height="320"></iframe>`,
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
  const fill = (card: object | null = CARD, ...flags: string[]) => new Promise<{ status: number | null; stdout: string; stderr: string; args: string[] }>((done) => {
    const args = [join(bin, "egg-card.mjs"), ...flags];
    const child = spawn("node", args, { env: env() });
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("exit", (status) => done({ status, stdout, stderr, args }));
    child.stdin.end(card ? JSON.stringify(card) : "");
  });
  /** The line it says, and the parts it names as typed. */
  const said = (r: { stdout: string }) => r.stdout.split("\n").filter((l) => !l.startsWith("parts:")).join("\n").trim();
  const parts = (r: { stdout: string }) => /^parts: ?(.*)$/m.exec(r.stdout)?.[1] ?? null;
  const NONE = "The card could not be typed: no card number box was found on the open pages. Nothing was typed and nothing was paid.\n";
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
    expect(said(done)).toBe("Filled: card number, expiry, security code, name on card, postcode");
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
    expect(said(done)).toBe("Filled: card number, expiry, security code");
    expect(await value("[name=cardnumber]", "#n")).toBe("4242 4242 4242 4242");
    expect(await value("[name=exp-date]", "#e")).toBe("07 / 31");
    expect(await value("[name=cvc]", "#e")).toBe("987");
    expect(await value("[name=ship-zip]")).toBe("10001");
  }, 60_000);

  it("picks month and year from lists", async () => {
    await page.goto(`${site}/lists`);
    const done = await fill();
    expect(said(done)).toBe("Filled: card number, expiry month, expiry year, security code");
    expect(await page.locator("[name=exp_month]").inputValue()).toBe("7");
    expect(await page.locator("[name=exp_year]").inputValue()).toBe("2031");
    expect(await value("[name=cvv]")).toBe("987");
  }, 60_000);

  it("says so when no page has a card form, and refuses a card that did not arrive whole", async () => {
    await page.goto(`${site}/none`);
    const none = await fill();
    expect(none.status).toBe(3);
    expect(none.stderr).toBe(NONE);
    expect(none.stdout).toBe("");
    const broken = await fill({ number: "42" });
    expect(broken.status).toBe(1);
    expect(broken.stderr).toContain("not whole");
  }, 60_000);

  it("finds fields in a frame by the words above them, when their names say nothing", async () => {
    await page.goto(`${site}/worded`);
    await page.frameLocator("#c").locator("[name=f4]").waitFor();
    const done = await fill();
    expect(done.stderr).toBe("");
    expect(done.status).toBe(0);
    expect(said(done)).toBe("Filled: card number, expiry, security code, name on card");
    expect(done.stdout + done.stderr).not.toContain("4242");
    expect(await value("[name=f1]", "#c")).toBe("4242424242424242");
    expect(await value("[name=f2]", "#c")).toBe("Sam Owner");
    expect(await value("[name=f3]", "#c")).toBe("07/31");
    expect(await value("[name=f4]", "#c")).toBe("987");
    expect(await value("[name=q]")).toBe("");
  }, 60_000);

  it("finds fields by a label that points at them", async () => {
    await page.goto(`${site}/labelled`);
    const done = await fill();
    expect(done.status).toBe(0);
    expect(said(done)).toBe("Filled: card number, expiry, security code, name on card");
    expect([await value("[name=f1]"), await value("[name=f2]"), await value("[name=f3]"), await value("[name=f4]")]).toEqual(["4242424242424242", "Sam Owner", "07/31", "987"]);
  }, 60_000);

  it("gives each label in a row its own box, and passes over words that are not a label", async () => {
    await page.goto(`${site}/rows`);
    const done = await fill();
    expect(done.status).toBe(0);
    expect(said(done)).toBe("Filled: card number, expiry, security code, name on card");
    expect([await value("[name=f1]"), await value("[name=f2]"), await value("[name=f3]"), await value("[name=f4]")]).toEqual(["Sam Owner", "4242424242424242", "07/31", "987"]);
    expect(await value("[name=q]")).toBe("");
  }, 60_000);

  it("finds a box by a label after it, a label with a hint, and words inside a shadow root", async () => {
    await page.goto(`${site}/shapes`);
    const done = await fill();
    expect(done.status).toBe(0);
    expect(said(done)).toBe("Filled: card number, expiry, security code");
    expect([await value("[name=f1]"), await value("[name=f2]"), await value("[name=f3]")]).toEqual(["4242 4242 4242 4242", "07 / 31", "987"]);
  }, 60_000);

  it("says which boxes it did not find when the number went in and the code had nowhere to go", async () => {
    await page.goto(`${site}/codeless`);
    const done = await fill();
    expect(done.status).toBe(4);
    expect(done.stdout).toBe("parts: number expiry\n");
    expect(done.stderr).toBe("Typed the card number, expiry, but found no box for: security code. Nothing was paid.\n");
    expect(await value("[name=f1]")).toBe("4242424242424242");
    expect(await value("[name=f3]")).toBe("");
    await page.goto(`${site}/short`);
    const short = await fill();
    expect(short.status).toBe(4);
    expect(short.stderr).toBe("Typed the security code, but the card number did not go in, and found no box for: expiry. Nothing was paid.\n");
    expect(short.stdout + short.stderr).not.toContain("4242");
  }, 60_000);

  it("types nothing on a page whose boxes are for something else", async () => {
    await page.goto(`${site}/other`);
    const done = await fill();
    expect(done.status).toBe(3);
    expect(done.stderr).toBe(NONE);
    expect([await value("[name=q]"), await value("[name=email]"), await value("[name=gift]")]).toEqual(["", "", ""]);
  }, 60_000);

  it("looks for the card number box without a card, and types nothing", async () => {
    await page.goto(`${site}/worded`);
    await page.frameLocator("#c").locator("[name=f4]").waitFor();
    const there = await fill(null, "--check");
    expect(there.status).toBe(0);
    expect(there.stdout).toBe(`A card number box is on the open page at ${new URL(site).host}.\n`);
    expect(there.stderr).toBe("");
    expect([await value("[name=f1]", "#c"), await value("[name=f3]", "#c"), await value("[name=f4]", "#c")]).toEqual(["", "", ""]);
    await page.goto(`${site}/other`);
    const none = await fill(null, "--check");
    expect(none.status).toBe(3);
    expect(none.stderr).toBe(NONE);
    expect(none.stdout).toBe("");
  }, 60_000);

  it("names the parts it typed, for the worker to keep", async () => {
    await page.goto(`${site}/plain`);
    expect(parts(await fill())).toBe("number expiry cvc name");
    await page.goto(`${site}/lists`);
    expect(parts(await fill())).toBe("number month year cvc");
  }, 60_000);

  it("types one expiry into a box for the month and a box for the year, as boxes and as lists", async () => {
    await page.goto(`${site}/mmyy`);
    const boxes = await fill();
    expect(boxes.stderr).toBe("");
    expect(said(boxes)).toBe("Filled: card number, expiry month, expiry year, security code");
    expect([await value("[name=f1]"), await value("[name=f2]"), await value("[name=f3]"), await value("[name=f4]")]).toEqual(["4242424242424242", "07", "31", "987"]);
    await page.goto(`${site}/twolists`);
    const lists = await fill();
    expect(lists.stderr).toBe("");
    expect(said(lists)).toBe("Filled: card number, expiry month, expiry year, security code");
    expect([await value("[name=a]"), await value("[name=b]"), await value("[name=f4]")]).toEqual(["7", "2031", "987"]);
  }, 60_000);

  it("types each part into the box that is clicked into, on a page that names nothing", async () => {
    await page.goto(`${site}/bare`);
    const blind = await fill();
    expect(blind.status).toBe(3);
    // Nothing is clicked into yet.
    await page.evaluate("document.activeElement?.blur()");
    const idle = await fill(CARD, "--into", "number");
    expect(idle.status).toBe(3);
    expect(idle.stderr).toBe("No box is clicked into on the open pages. Click into the box for the card number, then run the same command again. Nothing was typed.\n");
    expect(parts(idle)).toBe("");
    const go = async (css: string, kind: string) => { await page.click(css); return fill(CARD, "--into", kind); };
    const number = await go("[name=a]", "number");
    expect(number.status).toBe(0);
    expect(number.stdout).toBe("Typed the card number into the box that is clicked into.\nparts: number\n");
    expect(number.stdout + number.stderr).not.toContain("4242");
    // A box with room for two takes the month of the expiry, and says so.
    expect(parts(await go("[name=b]", "expiry"))).toBe("month");
    expect(parts(await go("[name=c]", "year"))).toBe("year");
    expect(parts(await go("[name=d]", "cvc"))).toBe("cvc");
    expect([await value("[name=a]"), await value("[name=b]"), await value("[name=c]"), await value("[name=d]"), await value("[name=q]")]).toEqual(["4242424242424242", "07", "31", "987", ""]);
    // A box inside a shadow root.
    await page.locator("#deep input").click();
    expect(parts(await fill(CARD, "--into", "name"))).toBe("name");
    expect(await page.locator("#deep input").inputValue()).toBe("Sam Owner");
  }, 90_000);

  it("types into a clicked box inside a frame from another origin", async () => {
    await page.goto(`${site}/outer`);
    const frame = page.frameLocator("#in");
    await frame.locator("[name=a]").click();
    const done = await fill(CARD, "--into", "number");
    expect(done.stderr).toBe("");
    expect(parts(done)).toBe("number");
    expect(await value("[name=a]", "#in")).toBe("4242424242424242");
    expect(await value("[name=top]")).toBe("");
  }, 60_000);

  it("types nothing into a clicked box that is plainly for something else", async () => {
    await page.goto(`${site}/bare`);
    await page.click("[name=q]");
    const search = await fill(CARD, "--into", "number");
    expect(search.status).toBe(3);
    expect(search.stderr).toContain("Nothing was typed: the box that is clicked into is for something else.");
    await page.click("[name=mail]");
    expect((await fill(CARD, "--into", "number")).status).toBe(3);
    expect([await value("[name=q]"), await value("[name=mail]")]).toEqual(["", ""]);
    await page.goto(`${site}/labelled`);
    await page.click("[name=f4]");
    const code = await fill(CARD, "--into", "number");
    expect(code.status).toBe(3);
    expect(code.stderr).toContain("reads as the security code, not the card number");
    expect(await value("[name=f4]")).toBe("");
    // The look before the owner is asked: a card is not needed, and nothing is typed.
    const look = await fill(null, "--check", "--into", "cvc");
    expect(look.status).toBe(0);
    expect(look.stdout).toBe(`A box is clicked into on the open page at ${new URL(site).host}.\n`);
    expect(await value("[name=f4]")).toBe("");
  }, 60_000);

  it("looks at the pages of every window", async () => {
    const other = await browser.newContext();
    try {
      const second = await other.newPage();
      await second.goto(`${site}/labelled`);
      await page.goto(`${site}/none`);
      const done = await fill();
      expect(done.status).toBe(0);
      expect(await second.locator("[name=f1]").inputValue()).toBe("4242424242424242");
    } finally { await other.close(); }
  }, 60_000);
});
