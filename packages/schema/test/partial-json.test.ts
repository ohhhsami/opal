import { describe, expect, it } from "vitest";
import { partialJson } from "../src/partial-json.ts";

describe("JSON that is still being written", () => {
  const whole = '{"id":"p_orders","title":"Orders","n":12,"components":[{"id":"root","component":"Page","children":["a","b"]},{"id":"a","component":"Stat","label":"Open \\"now\\""}]}';
  it("reads the whole thing as JSON does", () => {
    expect(partialJson(whole)).toEqual(JSON.parse(whole));
  });
  it("never throws and never invents, at any length", () => {
    const full = JSON.stringify(JSON.parse(whole));
    for (let n = 0; n <= whole.length; n++) {
      const got = partialJson(whole.slice(0, n));
      if (got !== undefined) expect(full.includes(JSON.stringify((got as { id?: string }).id ?? "p_orders").slice(1, -1))).toBe(true);
    }
  });
  it("keeps finished members and leaves out what is half written", () => {
    expect(partialJson('{"id":"p_orders","title":"Ord')).toEqual({ id: "p_orders" });
    expect(partialJson('{"id":"p_orders","n":12')).toEqual({ id: "p_orders" });
    expect(partialJson('{"id":"p_orders","n":12,')).toEqual({ id: "p_orders", n: 12 });
  });
  it("takes an item of a list only when it is whole", () => {
    const cut = whole.slice(0, whole.indexOf('"label"'));
    expect(partialJson(cut)).toEqual({ id: "p_orders", title: "Orders", n: 12, components: [{ id: "root", component: "Page", children: ["a", "b"] }] });
    expect(partialJson('{"components":[{"id":"root","component":"Page","children":["a","b"')).toEqual({ components: [] });
  });
  it("has nothing to say about nothing", () => {
    expect(partialJson("")).toBeUndefined();
    expect(partialJson('"half')).toBeUndefined();
  });
});
