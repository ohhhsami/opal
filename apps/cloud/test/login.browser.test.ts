// The program that puts a saved login into the machine's browser and takes it out (plan/47-logins.md), against a real
// Chrome: shop.example and other.example served over https from this computer, the session arriving on its input.
// It needs Chrome on this computer, so it runs only when asked: EGG_BROWSER_TEST=1 pnpm --filter @egg/cloud test
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { googleAppPath } from "@egg/schema";
import { chromium, type Browser, type BrowserContext } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const CHROME = process.env.EGG_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const on = process.env.EGG_BROWSER_TEST === "1" && existsSync(CHROME);
const bin = join(dirname(fileURLToPath(import.meta.url)), "..", "container", "bin");
const PORT = 9335;
const cookie = (name: string, value: string, domain: string) => ({ name, value, domain, path: "/", expires: Math.floor(Date.now() / 1000) + 86_400, httpOnly: true, secure: true, sameSite: "Lax" as const });
const session = (sid: string) => ({ site: "shop.example", session: { cookies: [cookie("sid", sid, ".shop.example")], origins: [{ origin: "https://www.shop.example", localStorage: [{ name: "token", value: "t-secret" }] }] } });

describe.runIf(on)("putting a login into a real browser and taking it out", () => {
  let server: Server;
  let chrome: ChildProcess;
  let browser: Browser;
  let context: BrowserContext;
  let dir: string;
  const env = () => ({ ...process.env, EGG_CDP: `http://127.0.0.1:${PORT}`, EGG_COOKIE_FLUSH_MS: "0", EGG_PLAYWRIGHT: dirname(dirname(createRequire(import.meta.url).resolve("playwright-core/package.json"))) });
  const run = (op: string, body: object) => new Promise<{ status: number | null; stdout: string; stderr: string }>((done) => {
    const child = spawn("node", [join(bin, "egg-login.mjs"), op], { env: env() });
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("exit", (status) => done({ status, stdout, stderr }));
    child.stdin.end(JSON.stringify(body));
  });

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "egg-login-"));
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=shop.example", "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem")], { stdio: "ignore" });
    // Signed in when the cookie is the good one; a password field otherwise, as a site whose session ran out.
    server = createServer({ key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) }, (req, res) => {
      res.setHeader("content-type", "text/html");
      if (req.headers.host === "accounts.google.com") return res.end("<title>Choose an account</title>");
      if (req.headers.host === "mail.google.com") {
        if (req.url === "/mail/u/0/") {
          const state = req.headers.cookie?.match(/\bsid=(\w+)/)?.[1];
          if (state === "good") return res.end("<title>Inbox</title>");
          return res.writeHead(302, { location: state === "other" ? "/mail/u/1/" :
            state === "landing" ? "/" : "https://accounts.google.com/v3/signin/identifier" }).end();
        }
        return res.end("<title>Public page or other account</title>");
      }
      res.end(/(^|; )sid=good/.test(req.headers.cookie ?? "") ? "<title>Orders</title><p>Your orders</p>" : `<title>Sign in</title><form><input name="email"><input type="password" name="pw"></form>`);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    chrome = spawn(CHROME, [`--user-data-dir=${join(dir, "profile")}`, `--remote-debugging-port=${PORT}`, "--headless=new", "--no-first-run", "--no-default-browser-check",
      `--host-resolver-rules=MAP *.example 127.0.0.1:${port}, MAP shop.example 127.0.0.1:${port}, MAP *.google.com 127.0.0.1:${port}, MAP * ~NOTFOUND`,
      "--no-proxy-server", "--disable-background-networking", "--ignore-certificate-errors", "about:blank"], { stdio: "ignore" });
    for (let i = 0; i < 60; i++) {
      if (await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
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
    const done = await run("open", session("good"));
    expect(done.stderr).toBe("");
    expect(done.status).toBe(0);
    expect(done.stdout.trim()).toBe("shop.example is open in your browser with the owner's saved session (1 cookies), and shows no password field.");
    expect(done.stdout + done.stderr).not.toContain("good");
    expect((await context.cookies("https://shop.example")).map((c) => `${c.name}=${c.value}`)).toEqual(["sid=good"]);
    const page = context.pages().find((p) => p.url().startsWith("https://shop.example"))!;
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

  it("opens the saved Gmail account directly and distinguishes a Google challenge from an unverifiable page", async () => {
    const site = "mail.google.com";
    const restore = (state: string) => run("open", {
      site, path: googleAppPath(site), session: { cookies: [cookie("sid", state, ".google.com")], origins: [] },
    });
    expect(await restore("good")).toMatchObject({ status: 0 });
    const inbox = context.pages().find(p => p.url() === "https://mail.google.com/mail/u/0/");
    expect(await inbox?.title()).toBe("Inbox");
    await inbox?.close();
    expect(await restore("stale")).toMatchObject({ status: 3, stderr: expect.stringContaining("Google is asking for sign-in") });
    for (const state of ["other", "landing"]) {
      expect(await restore(state)).toMatchObject({ status: 1, stderr: expect.stringContaining("Could not verify") });
    }
    expect(context.pages().some(p => p.url().includes("google.com"))).toBe(false);
    await run("forget", { logins: [{ site, domains: ["google.com"], origins: [] }] });
    expect(await context.cookies("https://mail.google.com")).toEqual([]);
  }, 60_000);

  it("refuses a session that did not arrive whole", async () => {
    const done = await run("open", { site: "shop.example; rm -rf /", session: {} });
    expect(done.status).toBe(1);
    expect(done.stderr).toContain("not whole");
  }, 60_000);
});
