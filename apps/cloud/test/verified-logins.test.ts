// The worker checks the owner's Done reply. The Hub must also match the run,
// site and saved account before keeping that verification (E7, E9).
import type { LoginSession } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { Logins } from "../src/logins/logins.ts";
import { open, seal, type Sealed } from "../src/vault-crypto.ts";
import { memoryDb } from "./db.ts";

const site = "mail.google.com";
const account = "a".repeat(64);
const different = "b".repeat(64);
const secret = "test-only-vault";
const user = { helper: "h_mail", run: "run_first" };
const next = { helper: "h_planner", run: "run_next" };
const cookie = (value: string, domain: string) => ({
  name: "sample", value, domain, path: "/", expires: -1, httpOnly: true, secure: true, sameSite: "Lax" as const,
});
const storage = (origin: string) => ({ origin, localStorage: [{ name: "sample", value: "synthetic-storage" }] });
const session = (value: string, googleAccount = account): LoginSession => ({
  googleAccount, cookies: [cookie(value, ".google.com"), cookie(value, site)], origins: [storage("https://" + site)],
});
const mac = { domains: ["google.com"], session: session("synthetic-mac") };

async function store(onVerifiedSeal?: () => Promise<void>) {
  const sql = memoryDb();
  const logins = new Logins({
    sql, changed: () => {}, stop: async () => {}, now: () => new Date("2026-12-16T00:00:00Z"),
    open: (name, value) => open(secret, name, value),
    seal: async (name, value) => {
      const sealed = await seal(secret, name, value);
      if (name.startsWith("verified:")) await onVerifiedSeal?.();
      return sealed;
    },
  });
  await logins.put(site, mac);
  const binding = logins.find(site)!.at;
  const done = { ...user, binding, session: session("synthetic-verified") };
  const rows = () => sql.exec<Sealed>("SELECT * FROM login_verified");
  return { logins, done, rows };
}

describe("a verified Google sign-in", () => {
  it("seals only the chosen site, reuses it for another eligible helper and leaves Mac renewal separate", async () => {
    const { logins, done, rows } = await store();
    const incoming = structuredClone(done.session);
    incoming.cookies.push(...["accounts.google.com", ".drive.google.com", "elsewhere.example", "google.com"].map(d => cookie("outside", d)));
    incoming.origins.push(...["https://accounts.google.com", "https://drive.google.com", "http://" + site].map(storage));
    await logins.open(site, user);
    expect(await logins.remember(site, { ...done, session: incoming })).toBe(true);
    const [sealed] = rows();
    expect(JSON.stringify([sealed, logins.state()])).not.toMatch(/synthetic-|a{64}/);
    expect(await open(secret, "verified:drive.google.com:" + done.binding, sealed)).toBeNull();
    expect(await open(secret, "verified:" + site + ":other", sealed)).toBeNull();
    const verified = { session: done.session, verified: sealed.iv };
    expect(await logins.open(site, next)).toMatchObject(verified);
    expect(await logins.open(site)).toMatchObject({ session: mac.session });
    const fresh = session("synthetic-renewal");
    await logins.put(site, { ...mac, session: fresh, renewing: done.binding });
    expect(await logins.open(site, { ...next, version: done.binding })).toHaveProperty("error");
    expect(await logins.open(site, next)).toMatchObject(verified);
    expect(await logins.open(site, { ...next, macOnly: true })).toMatchObject({ session: fresh });
  });

  it("rejects a different run, helper, binding or unverified account even at the same site", async () => {
    const { logins, done, rows } = await store();
    expect(await logins.remember(site, done)).toBe(false);
    await logins.open(site, user);
    for (const patch of [{ helper: next.helper }, { run: next.run }, { binding: "old" }])
      expect(await logins.remember(site, { ...done, ...patch })).toBe(false);
    for (const googleAccount of [undefined, "invalid", different]) {
      const unmatched = { ...done.session, googleAccount };
      expect(await logins.remember(site, { ...done, session: unmatched })).toBe(false);
      expect(await logins.put(site, { ...mac, renewing: done.binding, session: unmatched })).toHaveProperty("error");
    }
    const sibling = { ...done.session, cookies: [cookie("outside", "drive.google.com")] };
    expect(await logins.remember(site, { ...done, session: sibling })).toBe(false);
    await logins.put(site, { ...mac, session: { ...mac.session, googleAccount: undefined } });
    await logins.open(site, user);
    expect(await logins.remember(site, { ...done, binding: logins.find(site)!.at })).toBe(false);
    expect(rows()).toEqual([]);
  });

  it("ignores a stale challenge and falls back to the Mac only for the current verification", async () => {
    const { logins, done, rows } = await store();
    await logins.open(site, user);
    expect(await logins.remember(site, done)).toBe(true);
    const first = rows()[0].iv;
    const replacement = session("synthetic-later");
    await logins.open(site, next);
    expect(await logins.remember(site, { ...done, ...next, session: replacement })).toBe(true);
    const latest = rows()[0].iv;
    expect(latest).not.toBe(first);
    logins.forgetVerified(site, first);
    expect(await logins.open(site, user)).toMatchObject({ session: replacement, verified: latest });
    logins.forgetVerified(site, latest);
    expect(await logins.open(site, user)).toEqual({ login: logins.find(site), session: mac.session });
  });

  it.each(["replace", "revoke", "renew", "new run"])("rechecks the run and binding after sealing during %s", async change => {
    const sealing = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    let pause = false;
    const { logins, done, rows } = await store(async () => {
      if (pause) { sealing.resolve(); await resume.promise; }
    });
    await logins.open(site, user);
    expect(await logins.remember(site, done)).toBe(true);
    pause = true;
    const newer = session("synthetic-later");
    const saving = logins.remember(site, { ...done, session: newer });
    await sealing.promise;
    if (change === "replace") await logins.put(site, { ...mac, session: session("new-account", different) });
    if (change === "revoke") await logins.revoke(site);
    if (change === "renew") await logins.put(site, { ...mac, renewing: done.binding });
    if (change === "new run") await logins.open(site, { ...user, run: next.run });
    resume.resolve();
    expect(await saving).toBe(change === "renew");
    if (change === "replace" || change === "revoke") expect(rows()).toEqual([]);
    else expect(await logins.open(site, next)).toMatchObject({ session: change === "renew" ? newer : done.session });
  });
});
