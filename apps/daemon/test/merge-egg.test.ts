import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mergeEgg } from "../src/definition/merge-egg.ts";
import { first, newEgg } from "./fixture.ts";

const egg = (modules: object[], extra: object = {}) => JSON.stringify({ name: "e", format: 1, ...extra, modules }, null, 2);
const mod = (id: string, name = id) => ({ id, name, icon: "star", why: `For ${name}.` });

describe("egg.json merged by what it holds", () => {
  it("keeps the modules two runs each added", () => {
    const out = JSON.parse(mergeEgg(egg([mod("a")]), egg([mod("a"), mod("fitness")]), egg([mod("a"), mod("fortune")]))!);
    expect(out.modules.map((m: { id: string }) => m.id)).toEqual(["a", "fitness", "fortune"]);
  });
  it("takes a change one side made and the other left alone, and drops what the run removed", () => {
    const out = JSON.parse(mergeEgg(egg([mod("a"), mod("b")], { theme: "x" }), egg([mod("a"), mod("b"), mod("c")], { theme: "x" }), egg([mod("a", "Alpha")], { theme: "y" }))!);
    expect(out).toMatchObject({ theme: "y", modules: [mod("a", "Alpha"), mod("c")] });
  });
  it("gives up when both changed the same thing differently", () => {
    expect(mergeEgg(egg([mod("a")]), egg([mod("a", "One")]), egg([mod("a", "Two")]))).toBeNull();
    expect(mergeEgg(egg([], { theme: "x" }), egg([], { theme: "y" }), egg([], { theme: "z" }))).toBeNull();
    expect(mergeEgg("{", egg([]), egg([]))).toBeNull();
  });

  it("lets two runs side by side that each add a module both land", async () => {
    const e = await newEgg();
    const one = await e.gate.open("run_a", "h_first");
    const two = await e.gate.open("run_b", "h_first.b1");
    const add = (tree: string, id: string) => {
      const file = join(tree, "egg.json");
      const json = JSON.parse(readFileSync(file, "utf8"));
      writeFileSync(file, JSON.stringify({ ...json, modules: [...(json.modules ?? []), mod(id, id === "fitness" ? "Fitness" : "Fortune")] }, null, 2) + "\n");
    };
    add(one, "fitness");
    add(two, "fortune");
    expect((await e.gate.land("run_a", { hatchling: first(e), request: "fitness", subject: "Fitness" })).status).toBe("merged");
    expect((await e.gate.land("run_b", { hatchling: first(e), request: "fortune", subject: "Fortune" })).status).toBe("merged");
    expect(e.definition.egg.modules.map((m) => m.id)).toEqual(expect.arrayContaining(["fitness", "fortune"]));
    await e.gate.close("run_a");
    await e.gate.close("run_b");
  });
});
