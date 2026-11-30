// Websites live in sites/<page id>/ as free files: never checked as definition, written by whoever may write pages.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Hatchling, withEmbedBridge } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { outsideScope } from "../src/definition/classify.ts";
import { readTree } from "../src/definition/files.ts";
import { siteType } from "../src/definition/sites.ts";

const withDefinition = (definition: Hatchling["scope"]["definition"]) => ({ id: "h_k", scope: { read: [], write: [], definition, internet: false } }) as unknown as Hatchling;

describe("websites", () => {
  it("are not read as definition, whatever files they hold", () => {
    const dir = mkdtempSync(join(tmpdir(), "egg-sites-"));
    mkdirSync(join(dir, "pages"), { recursive: true });
    mkdirSync(join(dir, "sites", "p_shop", "data"), { recursive: true });
    writeFileSync(join(dir, "pages", "p_shop.json"), "{}");
    writeFileSync(join(dir, "sites", "p_shop", "index.html"), "<html></html>");
    writeFileSync(join(dir, "sites", "p_shop", "data", "menu.json"), "not json at all");
    writeFileSync(join(dir, "sites", "p_shop", "README.md"), "# notes");
    expect(Object.keys(readTree(dir))).toEqual(["pages/p_shop.json"]);
  });

  it("may be written by a hatchling that may write pages, and only by one", () => {
    expect(outsideScope(["sites/p_shop/index.html", "sites/p_shop/assets/hero.png"], withDefinition(["pages", "views"]))).toEqual([]);
    expect(outsideScope(["sites/p_shop/index.html"], withDefinition(["views"]))).toEqual(["sites/p_shop/index.html"]);
  });

  it("are served with their real types", () => {
    expect(siteType("a/app.mjs")).toContain("javascript");
    expect(siteType("font.WOFF2")).toBe("font/woff2");
    expect(siteType("model.glb")).toBe("model/gltf-binary");
  });

  it("get the bridge first in their head, waiting for the data", async () => {
    const page = withEmbedBridge('<!doctype html><html><head><title>Shop</title></head><body></body></html>');
    expect(page.indexOf("window.egg=egg")).toBeLessThan(page.indexOf("<title>"));
    const script = /<script>([\s\S]*?)<\/script>/.exec(page)![1]!;
    let onMessage: (e: { source: unknown; data: unknown }) => void = () => {};
    const parent = { postMessage() {} };
    const window: { egg?: { data: unknown; ready: Promise<unknown>; onData: (fn: (d: unknown) => void) => void } } = {};
    new Function("window", "parent", "addEventListener", script)(window, parent, (_: string, fn: typeof onMessage) => { onMessage = fn; });
    const seen: unknown[] = [];
    window.egg!.onData((d) => seen.push(d));
    onMessage({ source: parent, data: { type: "egg:data", data: { classes: [1] } } });
    expect(await window.egg!.ready).toEqual({ classes: [1] });
    expect(seen).toEqual([{}, { classes: [1] }]);
  });
});
