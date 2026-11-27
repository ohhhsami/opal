import { describe, expect, it } from "vitest";
import { buildFailure } from "../src/machine/build-log.ts";

describe("why a build failed", () => {
  it("keeps apt's reasons after its last error line", () => {
    const log = [
      "Reading package lists...",
      "E: Unmet dependencies. Try 'apt --fix-broken install' with no packages (or specify a solution).",
      "E: The following information from --solver 3.0 may provide additional context:",
      "   Unable to satisfy dependencies. Reached two conflicting decisions:",
      "   1. libnss3-tools:amd64 is selected for install",
      "   2. libnss3-tools:amd64 Depends libnss3 (= 2:3.110-1)",
    ].join("\n");
    const why = buildFailure(log);
    expect(why).toContain("Unmet dependencies");
    expect(why).toContain("libnss3 (= 2:3.110-1)");
  });

  it("falls back to the last lines that read as errors", () => {
    expect(buildFailure("ok\nnpm error code E404\nnpm error 404 Not Found")).toBe("npm error code E404 | npm error 404 Not Found");
  });
});
