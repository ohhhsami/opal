import { describe, expect, it } from "vitest";
import { approvalAnswers, takesOver } from "../src/cloud.ts";

describe("takesOver", () => {
  it("knows an ask to take over the screen, however it is cased", () => {
    expect(takesOver({ action: "Take over screen: hCaptcha on a contact form" })).toBe(true);
    expect(takesOver({ action: "  take over screen" })).toBe(true);
  });
  it("leaves every other ask alone", () => {
    expect(takesOver({ action: "Submit the contact form" })).toBe(false);
    expect(takesOver({ action: "Sign in to take over screen" })).toBe(false);
  });
});

describe("approvalAnswers", () => {
  const said = (a: Parameters<typeof approvalAnswers>[0]) => approvalAnswers(a).map((o) => `${o.label}=${o.decision}`);
  it("gives the card in Opal and the card in the chat the same answers, the yes first", () => {
    expect(said({ action: "Submit the contact form" })).toEqual(["Once=once", "Always=always", "Deny=deny"]);
  });
  it("has no Always for a payment or a sign-in", () => {
    expect(said({ action: "Pay 12.00 EUR at shop.example", onceOnly: true })).toEqual(["Once=once", "Deny=deny"]);
  });
  it("answers a screen to take over with Done or Not done", () => {
    expect(said({ action: "Take over screen: a CAPTCHA" })).toEqual(["Done=once", "Not done=deny"]);
  });
});
