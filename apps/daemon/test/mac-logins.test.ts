// Logins on the Mac (plan/47-logins.md): what Opal's own Chrome holds for the site goes up once, cut to its domains,
// closing the window saves, Cancel keeps nothing, and a session is renewed from the same Chrome without a window.
import { describe, expect, it } from "vitest";
import type { LoginSession } from "@egg/schema";
import type { OpenChrome } from "../src/logins/chrome.ts";
import { MacLogins } from "../src/logins/mac-logins.ts";
import type { Services } from "../src/services.ts";

const cookie = (name: string, domain: string) => ({ name, value: `v-${name}`, domain, path: "/", expires: -1, httpOnly: true, secure: true, sameSite: "Lax" as const });

/** A stand-in Chrome: pages at some addresses, cookies of several sites, a password field or not. */
function chrome(urls: string[], password = false) {
  const pages = urls.map((url) => ({
    url: () => url,
    evaluate: async () => [{ name: "token", value: `t-${new URL(url).hostname}` }],
    waitForLoadState: async () => undefined, waitForTimeout: async () => undefined,
    locator: () => ({ count: async () => (password ? 1 : 0) }),
  }));
  const handlers: (() => void)[] = [];
  let connected = true;
  const opened = {
    launched: [] as { url: string; headless: boolean }[], closed: 0,
    pages,
    quit: () => { connected = false; handlers.forEach((h) => h()); },
    chrome: {
      browser: { on: (_: string, h: () => void) => handlers.push(h), isConnected: () => connected },
      context: { pages: () => pages, cookies: async () => [cookie("sid", ".shop.example"), cookie("SID", ".google.com"), cookie("pay", "pay.other.example")], newPage: async () => pages[0] },
      close: async () => { opened.closed++; connected = false; },
    } as unknown as OpenChrome,
  };
  return opened;
}

function mac(c: ReturnType<typeof chrome>, saved: string[] = []) {
  const puts: { path: string; body: { domains: string[]; session: LoginSession } }[] = [];
  const meta = new Map<string, string>();
  const services = {
    cloud: {
      connected: true,
      call: async (method: string, path: string, body?: unknown) => {
        if (method === "PUT") puts.push({ path, body: body as never });
        return { logins: saved.map((site) => ({ site, domains: [site], at: "2026-12-06T10:00:00.000Z" })) };
      },
    },
    egg: { db: { meta: (k: string) => meta.get(k) ?? null, setMeta: (k: string, v: string) => meta.set(k, v) } },
  } as unknown as Services;
  const m = new MacLogins(services, async (o) => { c.launched.push({ url: o.url, headless: o.headless }); return c.chrome; }, "/nowhere/logins-chrome");
  return { m, puts, meta };
}

describe("signing in on the Mac", () => {
  it("opens Opal's Chrome at the site, and Save sends the site's session only", async () => {
    const c = chrome(["https://www.shop.example/account"]);
    const { m, puts } = mac(c);
    await expect(m.begin("not a site")).rejects.toThrow("Not a site");
    await m.begin("https://www.Shop.example/login");
    expect(c.launched).toEqual([{ url: "https://shop.example", headless: false }]);
    expect((await m.view()).open).toBe("shop.example");
    await m.finish(true);
    expect(c.closed).toBe(1);
    expect(puts).toHaveLength(1);
    expect(puts[0]!.path).toBe("/logins/shop.example");
    expect(puts[0]!.body.domains).toEqual(["shop.example"]);
    expect(puts[0]!.body.session.cookies.map((x) => x.name)).toEqual(["sid"]);
    expect(puts[0]!.body.session.origins).toEqual([{ origin: "https://www.shop.example", localStorage: [{ name: "token", value: "t-www.shop.example" }] }]);
    expect((await m.view()).open).toBeNull();
  });

  it("keeps the last page's domain too, unless it is a sign-in provider's", async () => {
    const other = chrome(["https://shop.example/", "https://pay.other.example/done"]);
    const one = mac(other);
    await one.m.begin("shop.example");
    await one.m.finish(true);
    expect(one.puts[0]!.body.domains).toEqual(["shop.example", "other.example"]);
    expect(one.puts[0]!.body.session.cookies.map((x) => x.name)).toEqual(["sid", "pay"]);
    const google = chrome(["https://shop.example/", "https://accounts.google.com/signin"]);
    const two = mac(google);
    await two.m.begin("shop.example");
    await two.m.finish(true);
    expect(two.puts[0]!.body.domains).toEqual(["shop.example"]);
  });

  it("saves when the owner quits Chrome, and Cancel keeps nothing", async () => {
    const c = chrome(["https://shop.example/"]);
    const { m, puts } = mac(c);
    await m.begin("shop.example");
    await m.finish(false);
    expect(puts).toHaveLength(0);
    const d = chrome(["https://shop.example/"]);
    const quit = mac(d);
    await quit.m.begin("shop.example");
    await new Promise((r) => setTimeout(r, 3100));
    d.quit();
    await new Promise((r) => setTimeout(r, 20));
    expect(quit.puts).toHaveLength(1);
  }, 8000);
});

describe("renewing", () => {
  it("opens the same Chrome without a window and sends a fresh session for the saved domains", async () => {
    const c = chrome(["https://shop.example/"]);
    const { m, puts, meta } = mac(c, ["shop.example"]);
    expect(await m.renew("unknown.example")).toBe(false);
    expect(await m.renew("shop.example")).toBe(true);
    expect(c.launched.at(-1)).toEqual({ url: "https://shop.example", headless: true });
    expect(puts[0]!.body.domains).toEqual(["shop.example"]);
    await m.renewAll();
    expect(puts).toHaveLength(2);
    expect(meta.get("logins:renewed")).toBeTruthy();
  });

  it("sends nothing when the Mac's Chrome is signed out too, or the window is open", async () => {
    const out = chrome(["https://shop.example/login"], true);
    const one = mac(out, ["shop.example"]);
    expect(await one.m.renew("shop.example")).toBe(false);
    expect(one.puts).toHaveLength(0);
    const c = chrome(["https://shop.example/"]);
    const two = mac(c, ["shop.example"]);
    await two.m.begin("shop.example");
    expect(await two.m.renew("shop.example")).toBe(false);
    await two.m.finish(false);
  });
});
