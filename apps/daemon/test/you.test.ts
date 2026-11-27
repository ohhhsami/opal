import { describe, expect, it } from "vitest";
import { pick } from "../src/you.ts";

describe("the owner's name", () => {
  it("uses the short account name when it starts the full first name", () => expect(pick("theo", "Theodore Reed")).toBe("Theo"));
  it("uses the full first name otherwise", () => expect(pick("jdoe", "Jane Doe")).toBe("Jane"));
  it("falls back to the account name", () => expect(pick("alex", "")).toBe("Alex"));
  it("gives nothing when there is nothing plain", () => expect(pick("a.b", "")).toBeNull());
});
