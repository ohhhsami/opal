import { expect, it } from "vitest";
import { firstRiders, waitingForBus } from "../src/views/first-bus.ts";

it("waits for the first helper across a reload, without replaying for existing workspaces", () => {
  expect(waitingForBus(null, true)).toBe(true);
  expect(waitingForBus("waiting", false)).toBe(true);
  expect(waitingForBus(null, false)).toBe(false);
  expect(waitingForBus("seen", false)).toBe(false);
  expect(waitingForBus("seen", true)).toBe(false);
});

it("brings the first group together even when a live event was missed, leaving Opal off the bus", () => {
  const riders = firstRiders([
    { id: "egg", kind: "hatchling", orb: true, label: "Opal" },
    { id: "a", kind: "hatchling", label: "A" },
    { id: "b", kind: "hatchling", label: "B" },
  ], [{ kind: "arrival", object: "a", key: "live" }]);
  expect(riders).toEqual([
    { kind: "arrival", object: "a", key: "live", firstBus: true },
    { kind: "arrival", object: "b", key: "first:b", firstBus: true },
  ]);
});
