import { expect, it } from "vitest";
import {
  directBinding, mailboxBinding, mailReadIntent, personalWebsite, requestedBindings, siteBinding,
  type AppInventory, type ConnectionShown,
} from "../src/index.ts";

const site = { site: "mail.google.com", domains: ["google.com"], at: "renewed", binding: "saved" };
const direct: ConnectionShown = { name: "Gmail", slug: "gmail", state: "on", how: "link", at: "direct" };
const fastmail: ConnectionShown = { ...direct, name: "Fastmail", slug: "fastmail" };
const apps: AppInventory = { logins: [site, { ...site, site: "drive.google.com" }], connections: [{ ...direct, name: "GitHub", slug: "github" }] };

it.each([
  "check email", "Check my e-mail.", "check mail", "Hey Opal, can you please check my emails?", "read my mail",
  "Check my inbox", "what’s in my inbox?", "What's new in my inbox?", "show me the last 3 emails", "any new mail?",
  "my latest email", "latest mail", "What is my latest email?", "list my unread emails", "Check my email for updates",
  "Check my email and tell me what’s important", "Check email again", "Read the latest Gmail message",
  "Get me my latest email", "I am signed in. Can you get me my latest email, please?",
  "I’m already logged in. Could you fetch me the last 3 emails?",
])("recognises a mailbox read in %s", request => {
  expect(mailReadIntent(request)).toBe(true);
  expect(requestedBindings(apps, request)).toEqual([siteBinding(site)]);
});

it.each([
  "email", "mail", "inbox", "my email", "what’s my email?", "check my email address", "Check email addresses",
  "Read the email field in Contacts", "Check email for duplicate addresses", "Add an email column", "Check email drafts",
  "Read my draft email", "Write an email", "Send email", "Email Jo", "Check mail and reply", "Send a note to alex@gmail.com",
  "Check alex@mail.google.com", "Check email from pat@example.com", "Check my email connection", "Check my inbox in Opal",
  "Check my Outlook email", "Read my Yahoo Mail", "Check my Fastmail inbox", "check my email on Proton Mail",
  "Check my email for Outlook", "Check the mailbox field", "Open my files", "Do I have email access?",
  "I am signed in to Outlook. Can you get me my latest email, please?",
])("does not infer Gmail for %s", request => {
  expect(mailReadIntent(request)).toBe(false);
  expect(requestedBindings(apps, request)).toEqual([]);
});

it("prefers a saved website, falls back to a direct Gmail and never infers disconnected or unnamed private routes", () => {
  expect(mailboxBinding({ logins: [site], connections: [direct] })).toEqual(siteBinding(site));
  expect(requestedBindings({ logins: [], connections: [direct] }, "check email")).toEqual([directBinding(direct)]);
  for (const connections of [[], [fastmail], [{ ...direct, state: "again" as const }], [{ ...direct, how: "address" as const }]]) {
    expect(requestedBindings({ logins: [], connections }, "check mail")).toEqual([]);
  }
  expect(mailboxBinding({ ...apps, catalogChecked: false })).toBeUndefined();
  expect(mailboxBinding({ ...apps, sitesChecked: false })).toBeUndefined();
  expect(personalWebsite("email")).toBeUndefined();
});

it("resolves explicit mail providers while a generic request stays ambiguous", () => {
  for (const other of ["outlook.live.com", "mail.yahoo.com", "mail.proton.me", "webmail.example"]) {
    const inventory = { logins: [site, { ...site, site: other }], connections: [] };
    expect(requestedBindings(inventory, "check my inbox")).toEqual([]);
    for (const name of ["Gmail", "Google Mail", "mail.google.com"]) {
      expect(requestedBindings(inventory, "check " + name)).toEqual([siteBinding(site)]);
    }
  }
  const inventory = { logins: [site], connections: [fastmail] };
  expect(requestedBindings(inventory, "check my email")).toEqual([]);
  expect(requestedBindings(inventory, "read my Fastmail inbox")).toEqual([directBinding(fastmail)]);
});
