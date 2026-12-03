// The worker says which build it is on GET /keys, so Egg can offer to deploy it again (plan/09-cloud-halves.md).
import { describe, expect, it } from "vitest";
import { buildOf, keysAnswer } from "../src/build.ts";
import { matchRoute } from "../src/routes.ts";

describe("which build the worker is", () => {
  it("is what the deploy put in EGG_BUILD", () => {
    expect(buildOf({ EGG_BUILD: "965ef5373fb4" })).toBe("965ef5373fb4");
    expect(buildOf({ EGG_BUILD: " 965ef5373fb4\n" })).toBe("965ef5373fb4");
  });
  it("is none for a worker deployed without one", () => {
    expect(buildOf({ EGG_BUILD: "" })).toBe(null);
    expect(buildOf({})).toBe(null);
  });
  it("goes out beside the provider names, on the route that asks for the token", () => {
    expect(matchRoute("GET", "/keys")).toMatchObject({ name: "keysList" });
    expect(keysAnswer(["openai"], { EGG_BUILD: "965ef5373fb4" })).toEqual({ providers: ["openai"], build: "965ef5373fb4" });
    expect(keysAnswer([], {})).toEqual({ providers: [], build: null });
  });
});
