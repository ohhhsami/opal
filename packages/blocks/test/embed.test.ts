import { describe, expect, it } from "vitest";
import { embedDocument } from "../src/render/media.tsx";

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
