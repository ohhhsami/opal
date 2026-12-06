// Opal's Chrome on this Mac (plan/47-logins.md), against a real Chrome: the sign-in window does not look automated to
// the page, its cookies outlive its quit, session cookies included, and Chrome without a window reads them back.
// It opens a window on screen for a few seconds, so it runs only when asked: EGG_BROWSER_TEST=1 pnpm --filter @egg/daemon test
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromePath, chromes } from "../src/logins/chrome.ts";

const on = process.env.EGG_BROWSER_TEST === "1" && chromePath() !== null;

describe.runIf(on)("Opal's Chrome", () => {
  let server: Server;
  let base = "";
  let profile = "";
  const seen: { path: string; webdriver: boolean }[] = [];

  beforeAll(async () => {
    profile = mkdtempSync(join(tmpdir(), "egg-chrome-"));
    // Cookies only for the window: what Chrome without a window holds, it read from the profile.
    server = createServer((req, res) => {
      if (req.url!.startsWith("/seen")) { seen.push(JSON.parse(decodeURIComponent(req.url!.split("?")[1]!))); res.end(); return; }
      if (!req.headers["user-agent"]?.includes("Headless")) res.setHeader("set-cookie", ["sess=s1; Path=/", "keep=k1; Path=/; Max-Age=600"]);
      res.setHeader("content-type", "text/html");
      res.end(`<script>fetch("/seen?" + encodeURIComponent(JSON.stringify({ path: location.pathname, webdriver: navigator.webdriver })))</script>`);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterAll(() => {
    server?.close();
    rmSync(profile, { recursive: true, force: true });
  });

  it("signs in in a window that is not automated, one at a time, and keeps its cookies when it quits", async () => {
    const window = await chromes.window({ profile, url: `${base}/signin` });
    await new Promise((r) => setTimeout(r, 4000));
    await expect(chromes.window({ profile, url: base })).rejects.toThrow("already open");
    await window.quit();
    expect(seen).toContainEqual({ path: "/signin", webdriver: false });
    const read = await chromes.headless({ profile });
    try {
      expect(read.context.pages().map((p) => new URL(p.url()).pathname)).toContain("/signin");
      expect((await read.context.cookies()).map((c) => `${c.name}=${c.value}`).sort()).toEqual(["keep=k1", "sess=s1"]);
    } finally {
      await read.close();
    }
  }, 60_000);

  it("renews at the site without the last tabs, still signed in", async () => {
    const renew = await chromes.headless({ profile, url: `${base}/renew` });
    try {
      expect(renew.context.pages().map((p) => new URL(p.url()).pathname)).toEqual(["/renew"]);
      expect((await renew.context.cookies()).map((c) => c.name).sort()).toEqual(["keep", "sess"]);
    } finally {
      await renew.close();
    }
  }, 60_000);
});
