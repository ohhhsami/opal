import { type AppInventory, type ConnectionShown, directBinding, siteBinding } from "@egg/schema";
import { afterEach, expect, it, vi } from "vitest";
import { loadSettings } from "../src/config.ts";
import { appSetup, siteSetup } from "../src/runs/setup-app.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const login = { site: "mail.google.com", domains: ["google.com"], at: "renewed", binding: "saved" };
const gmail: ConnectionShown = { name: "Gmail", slug: "gmail", state: "on", how: "link", at: "direct" };
let service: Services | undefined;
afterEach(async () => {
  if (!service) return;
  await service.stop();
  await service.egg.close();
  service = undefined;
});

async function setup(inventory: AppInventory) {
  const fetcher = vi.fn(async (url: string) => {
    if (new URL(url).pathname !== "/apps/access") throw new Error("unexpected lookup");
    return Response.json(inventory);
  });
  const s = service = new Services(await newEgg(false), { settings: { ...loadSettings(), agent: "fake" },
    keys: { cloudUrl: "https://cloud.test", cloudToken: "test" }, fetcher: fetcher as typeof fetch });
  return { s, fetcher };
}

it("uses the same verified Gmail for generic email and explicit app setup checks", async () => {
  const inventory = { logins: [login], connections: [gmail] };
  const { s, fetcher } = await setup(inventory);
  for (const name of ["email", "mail", "my inbox", "Gmail", "Google Mail", "mail.google.com"]) {
    expect(await appSetup(s, name)).toMatchObject({ ready: expect.stringContaining("Gmail is already connected"), binding: siteBinding(login) });
  }
  expect(await siteSetup(s, "email")).toMatchObject({ binding: siteBinding(login) });
  inventory.logins.length = 0;
  expect(await appSetup(s, "email")).toMatchObject({ binding: directBinding(gmail) });
  expect(fetcher.mock.calls.every(([url]) => url.endsWith("/apps/access"))).toBe(true);
});

it("avoids suggesting a provider when email is missing or ambiguous", async () => {
  const inventory: AppInventory = { logins: [], connections: [] };
  const { s, fetcher } = await setup(inventory);
  expect(await appSetup(s, "email")).toContain("which email provider");
  expect(await appSetup(s, "Gmail")).toMatchObject({ target: { kind: "app", name: login.site } });
  inventory.logins.push(login);
  inventory.connections.push({ ...gmail, name: "Fastmail", slug: "fastmail" });
  expect(await appSetup(s, "mail")).toContain("which email provider");
  expect(await appSetup(s, "Gmail")).toMatchObject({ binding: siteBinding(login) });
  expect(await appSetup(s, "someone@mail.google.com")).toContain("without an email address");
  expect(fetcher.mock.calls).toHaveLength(4);
});
