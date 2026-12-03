// A page that cannot be drawn loads itself again once; one that fails every time must not loop.
import { describe, expect, it } from "vitest";
import { mayReload } from "../src/Boundary.tsx";

describe("the page's own reload after it could not be drawn", () => {
  it("happens the first time", () => {
    expect(mayReload(1_000_000, null)).toBe(true);
    expect(mayReload(1_000_000, "not a time")).toBe(true);
  });
  it("does not happen again right after", () => {
    expect(mayReload(1_000_000, String(1_000_000 - 5_000))).toBe(false);
    expect(mayReload(1_000_000, String(1_000_000 - 60_000))).toBe(true);
  });
});
