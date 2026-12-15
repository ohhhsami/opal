import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AppDetail, type Picked } from "../src/views/AppDetail.tsx";
import { PERSONAL_APPS } from "../src/views/personal-apps.ts";
import type { Apps } from "../src/views/useApps.ts";
import { WalletForm } from "../src/views/WalletForm.tsx";

vi.mock("../src/views/published/store.ts", () => ({
  usePublishing: (select: (s: object) => unknown) => select({ signingIn: false, signInAt: null }),
}));

const website: Picked = { kind: "website", site: "shop.example" };
function panel(picked: Picked, cloud: boolean, own = false) {
  const apps = { cloud: true, own, logins: { cloud } } as Apps;
  return renderToStaticMarkup(createElement(AppDetail, { picked, apps, onClose() {} }));
}

it("offers Opal sign-in in Apps until the account is linked", () => {
  const html = panel(website, false);
  expect(html).toContain("Sign in to Opal first");
  expect(html).toContain(">Sign in</button>");
});

it("offers the website directly for linked and personal deployments", () => {
  for (const picked of [website, ...PERSONAL_APPS.map(app => ({ kind: "personal" as const, app }))]) {
    const shared = panel(picked, true);
    expect(shared).toContain("Opal’s browser");
    expect(shared).toContain("Helpers can use this sign-in automatically");
    expect(shared).toContain("shared cloud");
    expect(shared).not.toContain("your own cloud");
    const personal = panel(picked, true, true);
    expect(personal).toContain("Opal’s browser");
    expect(personal).not.toContain("shared cloud");
    expect(personal).toContain("Helpers can use this sign-in automatically");
  }
});

it("leaves the shared card security code for checkout", () => {
  const form = (codeAtCheckout: boolean) => renderToStaticMarkup(createElement(WalletForm, {
    codeAtCheckout, open: "new", cards: [], busy: "", onCancel() {}, onAdd() {}, onSave() {}, onRemove() {},
  }));
  expect(form(true)).not.toContain("cc-csc");
  expect(form(false)).toContain("cc-csc");
});
