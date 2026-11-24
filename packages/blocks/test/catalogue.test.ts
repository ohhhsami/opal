import { Catalog, MessageProcessor } from "@a2ui/web_core/v1_0";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { a2uiCatalogue, allBlocks, FIELD_BLOCK, shortCatalogue } from "../src/defs/index.ts";
import { applyMessage, pageMessages, readPath, resolve, type Surfaces, writePath } from "../src/core/surface-model.ts";

const src = join(import.meta.dirname, "..", "src");
const read = (dir: string): string[] => readdirSync(join(src, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? read(join(dir, e.name)) : [join(dir, e.name)]));

describe("the catalogue", () => {
  it("is wide, and short enough for a hatchling to read", () => {
    expect(allBlocks().length).toBeGreaterThanOrEqual(70);
    expect(shortCatalogue().length / 4).toBeLessThan(8000);
  });

  it("gives every text a word budget and every block a height", () => {
    for (const b of allBlocks()) {
      expect(b.rows, b.name).toBeDefined();
      for (const [key, p] of Object.entries(b.props)) {
        if (p.meta.kind === "text") expect(p.meta.maxWords, `${b.name}.${key}`).toBeGreaterThan(0);
        // No free-form style property anywhere: every visual choice is a fixed list of options.
        if (["style", "className", "class", "color", "css"].includes(key)) expect(p.meta.kind, `${b.name}.${key}`).toBe("oneOf");
      }
    }
  });

  it("field blocks have no helper text", () => {
    for (const name of Object.values(FIELD_BLOCK)) expect(Object.keys(allBlocks().find((b) => b.name === name)!.props).sort()).toEqual(["label", "value"]);
  });

  it("has a renderer for every block", () => {
    const code = read("render").filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(join(src, f), "utf8")).join("\n");
    const pinned = ["Table", "Cards", "Board", "Calendar", "Timeline", "List", "Gallery"];
    const missing = allBlocks().map((b) => b.name).filter((n) => !code.includes(`registerBlock("${n}"`) && !Object.values(FIELD_BLOCK).includes(n) && !pinned.includes(n));
    expect(missing).toEqual([]);
  });

  it("block styles read tokens only: no colour literals", () => {
    for (const file of read("styles").filter((f) => f.endsWith(".css") && !f.endsWith("tokens.css"))) {
      const css = readFileSync(join(src, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      expect(css.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\((?!from)/g) ?? [], file).toEqual([]);
    }
  });

  it("is a valid A2UI 1.0 catalogue that the reference core loads and validates pages against", () => {
    const catalog = Catalog.fromJson(a2uiCatalogue() as never);
    expect(catalog.id).toBe("https://egg.app/catalogs/egg/v1/catalog.json");
    const errors: unknown[] = [];
    const processor = new MessageProcessor([catalog as never], { errorHandler: (e: unknown) => errors.push(e) } as never);
    const components = [
      { id: "root", component: "Page", children: ["stats", "add"] },
      { id: "stats", component: "StatRow", children: ["s_open"] },
      { id: "s_open", component: "Stat", label: "Open", value: { "@path": "/data/open" } },
      { id: "add", component: "QuickAdd", collection: "c_orders" },
    ];
    processor.processMessages(pageMessages("p_home", components as never, { data: { open: 3 } }) as never);
    expect(errors).toEqual([]);
    expect(processor.model.getSurface("p_home")).toBeDefined();
  });
});

describe("surfaces", () => {
  it("applies the four A2UI messages and resolves bindings", () => {
    let s: Surfaces = new Map();
    for (const m of pageMessages("p", [{ id: "root", component: "Page", children: ["a"] }], { data: { open: 2 } })) s = applyMessage(s, m);
    s = applyMessage(s, { version: "1.0", updateComponents: { surfaceId: "p", components: [{ id: "a", component: "Stat", label: "Open", value: { "@path": "/data/open" } }] } });
    s = applyMessage(s, { version: "1.0", updateDataModel: { surfaceId: "p", path: "/data/open", value: 5 } });
    const surface = s.get("p")!;
    expect(resolve(surface.components.get("a")!.value, surface.dataModel)).toBe(5);
    expect(() => applyMessage(s, { version: "1.0", createSurface: { surfaceId: "p" } })).toThrow(/already exists/);
    expect(applyMessage(s, { version: "1.0", deleteSurface: { surfaceId: "p" } }).size).toBe(0);
    expect(readPath(writePath({}, "/a/b~1c", 1), "/a/b~1c")).toBe(1);
    expect(writePath({ a: 1 }, "/a", null)).toEqual({});
  });
});
