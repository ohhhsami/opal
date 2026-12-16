// The program that puts a saved login into the machine's browser and takes it out (plan/47-logins.md), against a real
// Chrome: shop.example and other.example served over https from this computer, the session arriving on its input.
// It needs Chrome on this computer, so it runs only when asked: EGG_BROWSER_TEST=1 pnpm --filter @egg/cloud test
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { googleAppPath, type LoginSession } from "@egg/schema";
import { chromium, type Browser, type BrowserContext } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const CHROME = process.env.EGG_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const on = process.env.EGG_BROWSER_TEST === "1" && existsSync(CHROME);
const bin = join(dirname(fileURLToPath(import.meta.url)), "..", "container", "bin");
const cookie = (name: string, value: string, domain: string) => ({ name, value, domain, path: "/", expires: Math.floor(Date.now() / 1000) + 86_400, httpOnly: true, secure: true, sameSite: "Lax" as const });
const session = (sid: string) => ({ site: "shop.example", session: { cookies: [cookie("sid", sid, ".shop.example")], origins: [{ origin: "https://www.shop.example", localStorage: [{ name: "token", value: "t-secret" }] }] } });

describe.runIf(on)("putting a login into a real browser and taking it out", () => {
  let server: Server;
  let chrome: ChildProcess;
  let browser: Browser;
  let context: BrowserContext;
  let dir: string;
  let cdp: string;
  const env = () => ({ ...process.env, EGG_CDP: cdp, EGG_COOKIE_FLUSH_MS: "0", EGG_PLAYWRIGHT: dirname(dirname(createRequire(import.meta.url).resolve("playwright-core/package.json"))) });
  // The fixture has no Cloudflare interception. Keep the private callback inside this test.
  const stub = `
    const real = globalThis.fetch;
    globalThis.fetch = async (url, opts) => {
      if (String(url).startsWith("http://127.0.0.1:")) return real(url, opts);
      if (url !== "http://egg.internal/h/h_fixture/login/verified" || opts.redirect !== "error" ||
          opts.method !== "POST" || opts.headers["X-Opal-Check"] !== "fixture") throw Error("Unexpected request");
      process.send(JSON.parse(opts.body));
      return new Response(null, {status: 204});
    };`;
  const run = (op: string, body: object, verified?: (state: LoginSession) => void) => new Promise<{ status: number | null; stdout: string; stderr: string }>((done) => {
    const child = spawn("node", ["--import", "data:text/javascript," + encodeURIComponent(stub), join(bin, "egg-login.mjs"), op],
      { env: { ...env(), EGG_HATCHLING: "h_fixture" }, stdio: ["pipe", "pipe", "pipe", "ipc"] });
    child.on("message", value => verified?.(value as LoginSession));
    let stdout = "", stderr = "";
    child.stdout!.on("data", (d) => (stdout += d));
    child.stderr!.on("data", (d) => (stderr += d));
    child.on("close", (status) => done({ status, stdout, stderr }));
    child.stdin!.end(JSON.stringify(body));
  });

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "egg-login-"));
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=shop.example", "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem")], { stdio: "ignore" });
    // Signed in when the cookie is the good one; a password field otherwise, as a site whose session ran out.
    server = createServer({ key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) }, (req, res) => {
      res.setHeader("content-type", "text/html");
      if (req.headers.host === "accounts.google.com") return res.end('<title>Choose an account</title><input name="account">');
      if (req.headers.host === "mail.google.com") {
        if (req.url === "/mail/u/0/") {
          const state = req.headers.cookie?.match(/\bsid=(\w+)/)?.[1];
          if (state === "good") return res.end("<title>Inbox</title>");
          if (state === "identified") return res.end(`<title>Inbox</title><header id="gb">
            <a href="https://accounts.google.com/SignOutOptions?hl=en" aria-label="Google Account (Owner+Mail@Example.test)" title="owner+mail@example.test">Account</a>
            <a href="https://accounts.google.com/SignOutOptions" hidden title="hidden@example.test">Hidden</a>
            <a href="https://other.example/SignOutOptions" title="other@example.test">Another site</a></header>
            <a href="https://accounts.google.com/SignOutOptions" title="body@example.test">Email content</a>
            <iframe srcdoc='<div role="banner"><a href="https://accounts.google.com/SignOutOptions" title="frame@example.test">Frame</a></div>'></iframe>`);
          return res.writeHead(302, { location: state === "other" ? "/mail/u/1/" :
            state === "landing" ? "/" : "https://accounts.google.com/v3/signin/identifier" }).end();
        }
        return res.end("<title>Public page or other account</title>");
      }
      res.end(/(^|; )sid=good/.test(req.headers.cookie ?? "") ? "<title>Orders</title><p>Your orders</p>" : `<title>Sign in</title><form><input name="email"><input type="password" name="pw"></form>`);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    chrome = spawn(CHROME, [`--user-data-dir=${join(dir, "profile")}`, "--remote-debugging-port=0", "--headless=new", "--no-first-run", "--no-default-browser-check",
      `--host-resolver-rules=MAP *.example 127.0.0.1:${port}, MAP shop.example 127.0.0.1:${port}, MAP *.google.com 127.0.0.1:${port}, MAP * ~NOTFOUND`,
      "--no-proxy-server", "--disable-background-networking", "--ignore-certificate-errors", "about:blank"], { stdio: "ignore" });
    const activePort = join(dir, "profile", "DevToolsActivePort");
    for (let i = 0; i < 60 && !existsSync(activePort); i++) await new Promise((r) => setTimeout(r, 250));
    cdp = "http://127.0.0.1:" + readFileSync(activePort, "utf8").split("\n")[0];
    browser = await chromium.connectOverCDP(cdp, { noDefaults: true });
    context = browser.contexts()[0]!;
  }, 60_000);

  afterAll(async () => {
    await browser?.close().catch(() => undefined);
    chrome?.kill("SIGTERM");
    server?.close();
    await new Promise((r) => setTimeout(r, 500));
    rmSync(dir, { recursive: true, force: true });
  });

  it("adds the cookies and page storage, opens the site signed in, and never prints a value", async () => {
    const initial = context.pages()[0]!;
    expect(initial.url()).toBe("about:blank");
    const done = await run("open", session("good"));
    expect(done.stderr).toBe("");
    expect(done.status).toBe(0);
    expect(done.stdout.trim()).toBe("shop.example is open in your browser with the owner's saved session (1 cookies), and shows no password field.");
    expect(done.stdout + done.stderr).not.toContain("good");
    expect((await context.cookies("https://shop.example")).map((c) => `${c.name}=${c.value}`)).toEqual(["sid=good"]);
    const page = context.pages().find((p) => p.url().startsWith("https://shop.example"))!;
    expect(page).toBe(initial);
    expect(await page.evaluate("!document.hidden")).toBe(true);
    expect(await page.title()).toBe("Orders");
    const www = await context.newPage();
    await www.goto("https://www.shop.example");
    expect(await www.evaluate(() => localStorage.getItem("token"))).toBe("t-secret");
    await www.close();
  }, 60_000);

  it("says the session ran out when the site still asks for a password", async () => {
    const done = await run("open", session("stale"));
    expect(done.status).toBe(3);
    expect(done.stderr).toContain("shop.example shows a password field");
    expect((await run("check", { site: "shop.example" })).status).toBe(3);
    const challenge = context.pages().findLast(p => p.url() === "https://shop.example/")!;
    expect(await challenge.locator('input[type="password"]').isVisible()).toBe(true);
    expect(await challenge.evaluate("!document.hidden")).toBe(true);
  }, 60_000);

  it("takes the site's cookies, storage and tabs out, and leaves another site's", async () => {
    await context.addCookies([cookie("keep", "yes", ".other.example")]);
    const other = await context.newPage();
    await other.goto("https://other.example");
    const done = await run("forget", { logins: [{ site: "shop.example", domains: ["shop.example"], origins: ["https://www.shop.example"] }] });
    expect(done.status).toBe(0);
    expect(done.stdout.trim()).toBe("Signed out of shop.example");
    expect(await context.cookies("https://shop.example")).toEqual([]);
    expect((await context.cookies("https://other.example")).map((c) => c.name)).toEqual(["keep"]);
    expect(context.pages().some((p) => p.url().includes("shop.example"))).toBe(false);
    expect(context.pages().some((p) => p.url().startsWith("https://other.example"))).toBe(true);
    const www = await context.newPage();
    await www.goto("https://www.shop.example");
    expect(await www.evaluate(() => localStorage.getItem("token"))).toBeNull();
  }, 60_000);

  const site = "mail.google.com";
  const app = { site, path: googleAppPath(site) };
  const restore = (state: string, renewed = false, googleAccount?: string) => run("open", {
    ...app, renewed, session: { cookies: [cookie("sid", state, ".google.com")], origins: [], googleAccount },
  });
  const forget = () => run("forget", { logins: [{ site, domains: ["google.com"], origins: [] }] });

  it("opens only the expected Gmail account", async () => {
    expect(await restore("good")).toMatchObject({ status: 0 });
    const inbox = context.pages().find(p => p.url() === "https://mail.google.com/mail/u/0/");
    expect(await inbox?.title()).toBe("Inbox");
    await inbox?.close();
    for (const state of ["other", "landing"]) {
      expect(await restore(state)).toMatchObject({ status: 1, stderr: expect.stringContaining("Could not verify") });
      const page = context.pages().find(p => p.url().startsWith("https://mail.google.com"))!;
      expect(await page.title()).toBe("Public page or other account");
      expect(await page.evaluate("!document.hidden")).toBe(true);
      expect((await run("check", app)).status).toBe(1);
      expect(page.isClosed()).toBe(false);
      expect((await forget()).status).toBe(0);
    }
    expect(context.pages().some(p => p.url().includes("google.com"))).toBe(false);
    expect(await context.cookies("https://mail.google.com")).toEqual([]);
  }, 60_000);

  it("matches the saved Google account even after the first account changes, without printing identity", async () => {
    const hash = (email: string) => createHash("sha256").update(email).digest("hex");
    const googleAccount = hash("owner+mail@example.test");
    const other = hash("other@example.test");
    const check = () => run("check", { ...app, googleAccount });
    const safe = (result: Awaited<ReturnType<typeof run>>, status: number) => {
      expect(result.status).toBe(status);
      const output = result.stderr + result.stdout;
      expect(output).not.toMatch(/@example\.test|identified|\/mail\/u\//i);
      expect(output).not.toContain(googleAccount);
      expect(output).not.toContain(other);
    };
    safe(await restore("identified", false, other), 5);
    safe(await run("check", { ...app, googleAccount: other }), 5);
    expect((await forget()).status).toBe(0);
    safe(await restore("identified", false, googleAccount), 0);
    safe(await check(), 0);
    const page = context.pages().find(p => p.url().startsWith("https://mail.google.com/"))!;
    // Conflicting labels are inconclusive. An unrelated label cannot fill a missing identity.
    await page.evaluate('document.querySelector("a").title = "other@example.test"');
    safe(await check(), 1);
    await page.evaluate('document.querySelector("a").remove()');
    safe(await check(), 1);
    safe(await run("check", app), 0);
    expect((await forget()).status).toBe(0);
    safe(await restore("good", false, googleAccount), 1);
    expect((await forget()).status).toBe(0);
  }, 60_000);

  it("keeps an owner verification through cleanup for a later Gmail request", async () => {
    const googleAccount = createHash("sha256").update("owner+mail@example.test").digest("hex");
    const received: LoginSession[] = [];
    const verify = (extra: object) => run("check", { ...app, googleAccount, ...extra }, state => received.push(state));
    expect((await restore("stale", false, googleAccount)).status).toBe(3);
    expect((await verify({ ticket: "fixture" })).status).toBe(3);
    const page = context.pages().find(p => p.url().startsWith("https://accounts.google.com/"))!;
    await context.addCookies([cookie("sid", "identified", ".google.com"), cookie("sibling", "other", "drive.google.com")]);
    await page.goto("https://mail.google.com/mail/u/0/#inbox");
    await page.evaluate('localStorage.setItem("fixture", "private-state")');
    expect((await verify({})).status).toBe(0);
    expect((await verify({ ticket: "fixture", googleAccount: "a".repeat(64) })).status).toBe(5);
    expect(received).toHaveLength(0);
    const done = await verify({ ticket: "fixture" });
    expect(done.status).toBe(0);
    expect(done.stdout + done.stderr).not.toMatch(/private-state|identified|fixture|example\.test/);
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      googleAccount, cookies: [{ name: "sid", value: "identified" }],
      origins: [{ origin: "https://mail.google.com", localStorage: [{ name: "fixture", value: "private-state" }] }],
    });
    expect((await forget()).status).toBe(0);
    expect(page.isClosed()).toBe(true);
    expect(await context.cookies("https://mail.google.com")).toEqual([]);
    expect((await run("open", { ...app, session: received[0] })).status).toBe(0);
    const inbox = context.pages().find(p => p.url().startsWith("https://mail.google.com/"))!;
    expect(await inbox.title()).toBe("Inbox");
    expect(await inbox.evaluate('localStorage.getItem("fixture")')).toBe("private-state");
    expect((await forget()).status).toBe(0);
  }, 60_000);

  it("keeps the provider page visible and does not disturb manual sign-in on retries or checks", async () => {
    const count = context.pages().length;
    expect(await restore("stale")).toMatchObject({ status: 3, stderr: expect.stringContaining("Google is asking for sign-in") });
    const page = context.pages().find(p => p.url().startsWith("https://accounts.google.com/"))!;
    expect(await page.title()).toBe("Choose an account");
    expect(await page.evaluate("!document.hidden")).toBe(true);
    const account = page.locator('input[name="account"]');
    await account.fill("manual");
    for (const result of [await run("check", app), await restore("good"), await restore("good", true)]) {
      expect(result.status).toBe(3);
      expect(result.stdout + result.stderr).not.toContain("manual");
    }
    expect(context.pages()).toHaveLength(count + 1);
    expect(await account.inputValue()).toBe("manual");
    expect((await context.cookies("https://mail.google.com"))[0]?.value).toBe("stale");

    // The owner moves through the browser, with a different account first.
    await page.goto("https://drive.google.com/mail/u/0/");
    expect((await run("check", app)).status).toBe(4);
    expect(page.url()).toBe("https://drive.google.com/mail/u/0/");
    for (const path of ["/mail/u/1/", "/mail/u/01/", "/mail/u/0/?authuser=1", "/mail/u/0/?authuser=0&authuser=1", "/"]) {
      await page.goto("https://mail.google.com" + path);
      expect((await run("check", app)).status).toBe(1);
      expect(page.url()).toBe("https://mail.google.com" + path);
    }
    await context.addCookies([cookie("sid", "good", ".google.com")]);
    await page.goto("https://mail.google.com/mail/u/0/#inbox");
    await page.evaluate('document.title = "Untouched"');
    expect((await run("check", app)).status).toBe(0);
    expect(await page.title()).toBe("Untouched");
    expect(context.pages()).toHaveLength(count + 1);
    const chooser = await context.newPage();
    await chooser.goto("https://accounts.google.com/v3/signin/accountchooser");
    await chooser.bringToFront();
    expect(await page.evaluate("document.hidden")).toBe(true);
    expect((await run("check", app)).status).toBe(3);
    await page.bringToFront();
    expect((await run("check", app)).status).toBe(0);
    expect(await page.evaluate("!document.hidden")).toBe(true);
    expect(chooser.isClosed()).toBe(false);
    expect((await forget()).status).toBe(0);
    expect(page.isClosed()).toBe(true);
    expect((await run("check", app)).status).toBe(4);
    expect(await context.cookies("https://mail.google.com")).toEqual([]);
  }, 60_000);

  it("retries an untouched chooser in place and clears a remaining challenge at run end", async () => {
    const count = context.pages().length;
    expect((await restore("stale")).status).toBe(3);
    const page = context.pages().find(p => p.url().startsWith("https://accounts.google.com/"))!;
    expect((await restore("good", true)).status).toBe(0);
    expect(await page.title()).toBe("Inbox");
    expect(context.pages()).toHaveLength(count + 1);
    expect((await forget()).status).toBe(0);
    expect((await restore("stale")).status).toBe(3);
    expect((await forget()).status).toBe(0);
    expect(context.pages().some(p => p.url().includes("google.com"))).toBe(false);
  }, 60_000);

  it("refuses a session that did not arrive whole", async () => {
    const done = await run("open", { site: "shop.example; rm -rf /", session: {} });
    expect(done.status).toBe(1);
    expect(done.stderr).toContain("not whole");
  }, 60_000);
});
