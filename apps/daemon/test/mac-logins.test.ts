// Logins on the Mac (plan/47-logins.md): the window the owner signs in to is left alone, and its session is read
// once it quits, from Chrome without a window, cut to the site's domains. Cancel keeps nothing. A session is renewed
// from the same profile without a window.
import { describe, expect, it, vi } from "vitest";
import type { LoginSession } from "@egg/schema";
import type { Chromes, OpenChrome } from "../src/logins/chrome.ts";
import { MacLogins } from "../src/logins/mac-logins.ts";
import type { Services } from "../src/services.ts";

const cookie = (name: string, domain: string) => ({ name, value: `v-${name}`, domain, path: "/", expires: -1, httpOnly: true, secure: true, sameSite: "Lax" as const });

/** A stand-in Chrome: the window, and without one the tabs it had, cookies of several sites, a password field or not. */
function chrome(urls: string[], password = false) {
  const pages = urls.map((url) => ({
    url: () => url,
    evaluate: async () => [{ name: "token", value: `t-${new URL(url).hostname}` }],
    waitForLoadState: async () => undefined, waitForTimeout: async () => undefined,
    locator: () => ({ count: async () => (password ? 1 : 0) }),
  }));
  let quit = () => undefined as void;
  const markers = new Map<string, string>();
  const opened = {
    profiles: [] as string[],
    launched: [] as { url?: string; headless: boolean }[], quits: 0, closed: 0, fail: null as string | null,
    /** The owner quits Chrome. */
    quit: () => quit(),
    chromes: {
      binding: (profile) => markers.get(profile) ?? null,
      remember: (profile, version) => { if (version) markers.set(profile, version); else markers.delete(profile); },
      window: async ({ url, profile }) => {
        opened.profiles.push(profile);
        opened.launched.push({ url, headless: false });
        const exited = new Promise<void>((done) => { quit = done; });
        return { exited, quit: async () => { opened.quits++; quit(); await exited; } };
      },
      headless: async ({ url }) => {
        opened.launched.push({ url, headless: true });
        if (opened.fail) throw new Error(opened.fail);
        return {
          browser: {},
          context: { pages: () => pages, cookies: async () => [cookie("sid", ".shop.example"), cookie("SID", ".google.com"), cookie("pay", "pay.other.example")], newPage: async () => pages[0] },
          close: async () => { opened.closed++; },
        } as unknown as OpenChrome;
      },
    } as Chromes,
  };
  return opened;
}

function mac(c: ReturnType<typeof chrome>, saved: string[] = []) {
  const puts: { path: string; body: { domains: string[]; session: LoginSession } }[] = [];
  const meta = new Map<string, string>();
  const services = {
    reach: { setupMark: "fixture" },
    cloud: {
      connected: true, own: true,
      call: async (method: string, path: string, body?: unknown) => {
        if (method === "PUT") puts.push({ path, body: body as never });
        return { logins: saved.map((site) => ({ site, domains: [site], at: "2026-12-06T10:00:00.000Z" })) };
      },
    },
    egg: { db: { meta: (k: string) => meta.get(k) ?? null, setMeta: (k: string, v: string) => meta.set(k, v) } },
  } as unknown as Services;
  const m = new MacLogins(services, c.chromes, "/nowhere/logins-chrome");
  return { m, puts, meta, services };
}

describe("signing in on the Mac", () => {
  it("saves and renews shared sessions, and never saves across an account switch", async () => {
    const c = chrome(["https://shop.example/"]);
    const { services, m, puts } = mac(c, ["shop.example"]);
    Object.assign(services, { reach: { begun: true }, keys: { networkAccount: { id: "a_1", name: "Ana" } } });
    Object.assign(services.cloud, { own: false });
    expect(await m.view()).toMatchObject({ cloud: true, logins: [{ site: "shop.example" }] });
    await m.begin("shop.example");
    await m.finish(true);
    expect(await m.renew("shop.example")).toBe(true);
    expect(puts).toHaveLength(2);
    await m.begin("shop.example");
    services.keys.networkAccount = { id: "a_2", name: "Ben" };
    await m.finish(true);
    expect(puts).toHaveLength(2);
    await m.begin("shop.example");
    expect(c.profiles[0]).toBe(c.profiles[1]);
    expect(c.profiles[2]).not.toBe(c.profiles[0]);
    await m.finish(false);
  });

  it("opens Opal's Chrome at the site, and Save quits it and sends the site's session only", async () => {
    const c = chrome(["https://www.shop.example/account"]);
    const { m, puts } = mac(c);
    await expect(m.begin("not a site")).rejects.toThrow("Not a site");
    await m.begin("https://www.Shop.example/login");
    expect(c.launched).toEqual([{ url: "https://shop.example", headless: false }]);
    expect((await m.view()).open).toBe("shop.example");
    await m.finish(true);
    expect(c.quits).toBe(1);
    expect(c.launched[1]).toEqual({ url: undefined, headless: true });
    expect(c.closed).toBe(1);
    expect(puts).toHaveLength(1);
    expect(puts[0]!.path).toBe("/logins/shop.example");
    expect(puts[0]!.body).not.toHaveProperty("renewing");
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
    expect(c.launched.filter((l) => l.headless)).toHaveLength(0);
    const d = chrome(["https://shop.example/"]);
    const quit = mac(d);
    await quit.m.begin("shop.example");
    d.quit();
    await new Promise((r) => setTimeout(r, 20));
    expect(quit.puts).toHaveLength(1);
    expect((await quit.m.view()).open).toBeNull();
  });

  it("says why when the session cannot be read", async () => {
    const c = chrome(["https://shop.example/"]);
    c.fail = "Chrome did not start";
    const { m, puts } = mac(c);
    await m.begin("shop.example");
    await m.finish(true);
    expect(puts).toHaveLength(0);
    expect((await m.view()).failed).toBe("Chrome did not start");
  });
});

describe("renewing", () => {
  it("renews only a version this profile saved, including after a different Mac signs in", async () => {
    const c = chrome(["https://shop.example/"]);
    const site = "shop.example";
    const { m, services, puts } = mac(c, [site]);
    expect(await m.renew(site)).toBe(false);
    await m.begin(site);
    await m.finish(true);
    const saved = "2026-12-06T10:00:00.000Z";
    const remote = vi.spyOn(services.cloud, "call");
    remote.mockResolvedValueOnce({ logins: [{ site, domains: [site], at: "new", binding: saved }] });
    expect(await m.renew(site)).toBe(true);
    remote.mockResolvedValueOnce({ logins: [{ site, domains: [site], at: "newer", binding: "other" }] });
    expect(await m.renew(site)).toBe(false);
    await m.begin(site);
    await m.finish(false);
    expect(await m.renew(site)).toBe(false);
    expect(puts).toHaveLength(2);
    await m.begin("mail.google.com");
    await m.finish(false);
    await m.begin("calendar.google.com");
    await m.finish(false);
    expect(c.profiles.at(-1)).not.toEqual(c.profiles.at(-2));
  });

  it("opens the same Chrome without a window and sends a fresh session for the saved domains", async () => {
    const c = chrome(["https://shop.example/"]);
    const { m, puts, meta } = mac(c, ["shop.example"]);
    expect(await m.renew("unknown.example")).toBe(false);
    await m.begin("shop.example");
    await m.finish(true);
    puts.length = 0;
    expect(await m.renew("shop.example")).toBe(true);
    expect(c.launched.at(-1)).toEqual({ url: "https://shop.example", headless: true });
    expect(puts[0]!.body.domains).toEqual(["shop.example"]);
    expect(puts[0]!.body).toMatchObject({ renewing: "2026-12-06T10:00:00.000Z" });
    await m.renewAll();
    expect(puts).toHaveLength(2);
    expect(meta.get("logins:renewed")).toBeTruthy();
  });

  it("sends nothing when the Mac's Chrome is signed out too, or the window is open", async () => {
    const out = chrome(["https://shop.example/login"], true);
    const one = mac(out, ["shop.example"]);
    await one.m.begin("shop.example");
    await one.m.finish(true);
    one.puts.length = 0;
    expect(await one.m.renew("shop.example")).toBe(false);
    expect(one.puts).toHaveLength(0);
    const c = chrome(["https://shop.example/"]);
    const two = mac(c, ["shop.example"]);
    await two.m.begin("shop.example");
    expect(await two.m.renew("shop.example")).toBe(false);
    await two.m.finish(false);
  });
});
