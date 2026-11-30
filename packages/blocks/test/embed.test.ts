import { describe, expect, it } from "vitest";
import { EMBED_CSP, embedDocument, recordIdsIn } from "../src/render/media.tsx";

/** Runs the bridge script of an embed document with a stand-in parent, and returns its `window.egg`. */
function bridgeOf(doc: string) {
  const script = /<body><script>([\s\S]*?)<\/script>/.exec(doc)?.[1];
  if (!script) throw new Error("No bridge");
  const window: { egg?: { data: Record<string, unknown>; ready: Promise<unknown> } } = {};
  new Function("window", "parent", "addEventListener", script)(window, { postMessage() {} }, () => {});
  return window.egg!;
}

describe("the embed bridge", () => {
  it("has the page data before the page's own script runs", async () => {
    const data = { menu: [{ id: "r_a", data: { f_name: "Espresso" } }] };
    const egg = bridgeOf(embedDocument("<p>x</p>", "", data));
    expect(egg.data).toEqual(data);
    expect(await egg.ready).toEqual(data);
  });

  it("keeps data that holds a closing script tag inside the script", () => {
    const data = { note: "</script><script>alert(1)</script>" };
    const doc = embedDocument("", "", data);
    expect(doc.match(/<\/script>/g)).toHaveLength(1);
    expect(bridgeOf(doc).data).toEqual(data);
  });
});

describe("a whole document in an embed", () => {
  const site = '<!doctype html><html lang="en"><head><title>Shop</title><link rel="stylesheet" href="style.css"></head><body class="hero"><script type="module" src="app.js"></script></body></html>';

  it("keeps its own document and gets the bridge in its head", () => {
    const doc = embedDocument(site, "--egg-ink:#111", { a: 1 }, true);
    expect(doc.startsWith("<!doctype html><html lang=\"en\"><head><meta charset")).toBe(true);
    expect(doc).toContain('<body class="hero">');
    expect(doc).not.toContain("overflow:");
    expect(doc.indexOf("window.egg=egg")).toBeLessThan(doc.indexOf("<title>"));
  });

  it("may load anything from the web", () => {
    expect(EMBED_CSP).toContain("default-src *");
    expect(EMBED_CSP).not.toContain("'none'");
  });

  it("takes HTML of any length", () => {
    const big = `<div>${"x".repeat(500_000)}</div>`;
    expect(embedDocument(big, "", {})).toContain(big);
  });
});

describe("what an embed may change", () => {
  it("is every record in the page's query results", () => {
    const data = { classes: { kind: "rows", rows: [{ id: "r_a", collection: "c_classes", data: {} }, { id: "r_b", collection: "c_classes", data: {} }] }, open: { kind: "value", value: 3 } };
    expect([...recordIdsIn(data, ["r_page"])].sort()).toEqual(["r_a", "r_b", "r_page"]);
  });
});

