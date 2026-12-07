import { expect, it } from "vitest";
import { byWho } from "../src/stage/Choices.tsx";

it("puts the helper's name in front of a button that sets it to work", () => {
  expect(byWho("Coshani", "Review launch items")).toBe("Coshani review launch items");
  expect(byWho("Opal", "Add a meal log")).toBe("Opal add a meal log");
  // A word in capitals keeps them.
  expect(byWho("Opal", "API keys")).toBe("Opal API keys");
  expect(byWho("Opal", "iPhone setup")).toBe("Opal iPhone setup");
  expect(byWho(undefined, "Not now")).toBe("Not now");
});
