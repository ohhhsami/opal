import { expect, it } from "vitest";
import { OPAL_ORIGIN } from "@egg/schema";
import { linkDoor } from "../src/links/door.ts";
import { publicEntry } from "../src/network/origins.ts";
import { clearCookie, sessionCookie, signToken, whoAsks } from "../src/network/token.ts";

const old = "https://egg-cloud.samiadji-fr-0d7.workers.dev";
const home = new URL("https://opal.land/");

it("opens the public account page without changing health checks on other workers", () => {
  expect(publicEntry(home)?.headers.get("location")).toBe("https://opal.land/account");
  for (const path of ["/account", "/world", "/s/aaaaaaaaaaaaaaaa"]) expect(publicEntry(new URL(path, home))).toBeNull();
  expect(publicEntry(new URL(old))).toBeNull();
});

it("does not authorize passkeys from the previous domain", () => {
  for (const origin of [old, OPAL_ORIGIN]) {
    expect(publicEntry(new URL("/.well-known/webauthn", origin))).toBeNull();
  }
});

it("keeps the apex out of Mac tunnels and unassigned hosts out of accounts", async () => {
  const env = { EGG_SHARED_DOMAIN: "opal.land" } as unknown as Env;
  const ask = (url: URL) => linkDoor(new Request(url), env, url);
  expect(await ask(new URL("/l/test", home))).toBeNull();
  expect((await ask(new URL("https://unused.opal.land/account")))?.status).toBe(404);
  expect((await ask(new URL("https://" + "a".repeat(32) + ".opal.land/account")))?.status).toBe(404);
});

it("uses a host-only account cookie while retaining earlier browser sessions on the previous host", async () => {
  const now = new Date();
  const token = await signToken("test", { id: "a_ada", name: "ada" }, "full", now);
  const read = (origin: string, cookie: string) => whoAsks("test", new Request(origin, { headers: { cookie } }), now);
  const cookie = sessionCookie(token, home);
  expect(cookie).toMatch(/^__Host-egg_session=.*; Path=\/; HttpOnly; .*; Secure$/);
  expect(clearCookie(home)).toContain("__Host-egg_session=;");
  expect(await read(OPAL_ORIGIN, "egg_session=" + token)).toBeNull();
  expect((await read(OPAL_ORIGIN, cookie.split(";")[0]!))?.account.id).toBe("a_ada");
  expect((await read(old, "egg_session=" + token))?.account.id).toBe("a_ada");
});
