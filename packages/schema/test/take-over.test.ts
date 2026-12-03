import { describe, expect, it } from "vitest";
import { takesOver } from "../src/cloud.ts";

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
