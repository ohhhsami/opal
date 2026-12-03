import { describe, expect, it } from "vitest";
import { kept } from "../src/stage/kept.ts";

describe("what the voice fetches", () => {
  const egg = "http://127.0.0.1:4317";

  it("comes through Egg when it would have come from outside", () => {
    expect(kept("https://huggingface.co/onnx-community/moonshine-base-ONNX/resolve/main/config.json", egg)).toBe(`${egg}/api/models/huggingface.co/onnx-community/moonshine-base-ONNX/resolve/main/config.json`);
    expect(kept("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/", egg)).toBe(`${egg}/api/models/cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/`);
  });

  it("is left alone otherwise", () => {
    expect(kept(`${egg}/ears/0.0.31/silero_vad_v6.onnx`, egg)).toBe(`${egg}/ears/0.0.31/silero_vad_v6.onnx`);
    expect(kept("https://example.com/huggingface.co/x", egg)).toBe("https://example.com/huggingface.co/x");
  });
});
