// Which network a copy is on (plan/34-publishing.md): the one it names, else the shared one, else its own cloud.
import { expect, test } from "vitest";
import { SHARED_NETWORK } from "../src/config.ts";
import { networkOf } from "../src/publish/network.ts";

const SHARED = "https://shared.test/";

test("a copy with no cloud of its own is on the shared network", () => {
  expect(networkOf({}, SHARED)).toBe("https://shared.test");
});

test("a cloud of one's own does not move a copy off the shared network", () => {
  expect(networkOf({ cloudUrl: "https://mine.test" }, SHARED)).toBe("https://shared.test");
});

test("a copy that names a network is on that one", () => {
  expect(networkOf({ networkUrl: "https://other.test/", cloudUrl: "https://mine.test" }, SHARED)).toBe("https://other.test");
});

test("with no shared network, a copy's own cloud is its network, and without one there is none", () => {
  expect(networkOf({ cloudUrl: "https://mine.test/" }, "")).toBe("https://mine.test");
  expect(networkOf({}, "")).toBeNull();
});

test("no test is on the shared network", () => {
  expect(SHARED_NETWORK).toBe("");
});
