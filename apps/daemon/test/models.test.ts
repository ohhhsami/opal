import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fromEgg, rangeOf } from "../src/models/serve.ts";
import { type Fetcher, type Kept, keptPath, ModelStore } from "../src/models/store.ts";

const folder = () => mkdtempSync(join(tmpdir(), "egg-models-"));
const BYTES = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 251));
const FILE = "onnx-community/small/resolve/main/onnx/model.onnx";
const now = () => Promise.resolve();

/** Outside, holding one file. `cutAfter` bytes into a reply the connection drops, for the first `cuts` replies. */
function outside(options: { cuts?: number; cutAfter?: number; ranges?: boolean; status?: number } = {}) {
  const asked: (string | undefined)[] = [];
  let cuts = options.cuts ?? 0;
  const fetcher: Fetcher = async (_url, init) => {
    asked.push(init.headers.range);
    if (options.status) return new Response(null, { status: options.status });
    const from = options.ranges === false ? 0 : Number(/bytes=(\d+)-/.exec(init.headers.range ?? "")?.[1] ?? 0);
    const cut = cuts-- > 0 ? from + (options.cutAfter ?? 300) : BYTES.length;
    // One piece for each read, so what came before a drop was really received.
    let at = from;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        const upto = Math.min(at + 100, cut, BYTES.length);
        if (at < upto) { c.enqueue(BYTES.subarray(at, upto)); at = upto; }
        else if (cut < BYTES.length) c.error(new Error("the connection dropped"));
        else c.close();
      },
    });
    const ranged = from > 0 && options.ranges !== false;
    return new Response(body, { status: ranged ? 206 : 200, headers: { etag: '"one"', ...(ranged ? { "content-range": `bytes ${from}-${BYTES.length - 1}/${BYTES.length}` } : { "content-length": String(BYTES.length) }) } });
  };
  return { fetcher, asked };
}

async function all(file: Kept | null, start = 0, end = BYTES.length - 1): Promise<Buffer> {
  if (file?.kind !== "file") throw new Error("no file");
  const got: Buffer[] = [];
  for await (const chunk of file.read(start, end)) got.push(Buffer.from(chunk));
  return Buffer.concat(got);
}

describe("models kept by Egg", () => {
  it("fetches a file once, and never asks outside for it again", async () => {
    const dir = folder();
    const out = outside();
    const store = new ModelStore(dir, out.fetcher, now);
    expect((await all(await store.open("huggingface.co", FILE))).equals(BYTES)).toBe(true);
    expect((await all(await store.open("huggingface.co", FILE))).equals(BYTES)).toBe(true);
    // Another daemon on the same folder, as after a restart, or for another browser.
    const again = outside();
    expect((await all(await new ModelStore(dir, again.fetcher, now).open("huggingface.co", FILE))).equals(BYTES)).toBe(true);
    expect(out.asked).toEqual([undefined]);
    expect(again.asked).toEqual([]);
    expect(readFileSync(join(dir, "huggingface.co", FILE)).equals(BYTES)).toBe(true);
  });

  it("gives two asks at once the same fetch, and a range of it", async () => {
    const out = outside();
    const store = new ModelStore(folder(), out.fetcher, now);
    const [a, b] = await Promise.all([store.open("huggingface.co", FILE), store.open("huggingface.co", FILE)]);
    const [whole, piece] = await Promise.all([all(a), all(b, 10, 19)]);
    expect(whole.equals(BYTES)).toBe(true);
    expect(piece.equals(BYTES.subarray(10, 20))).toBe(true);
    expect(out.asked).toHaveLength(1);
  });

  it("goes on from where a cut fetch stopped, for the one already reading", async () => {
    const out = outside({ cuts: 2 });
    const store = new ModelStore(folder(), out.fetcher, now);
    expect((await all(await store.open("huggingface.co", FILE))).equals(BYTES)).toBe(true);
    expect(out.asked).toEqual([undefined, "bytes=300-", "bytes=600-"]);
  });

  it("keeps the part when it gives up, and the next start goes on from it", async () => {
    const dir = folder();
    const dead = outside({ cuts: 99, cutAfter: 0 });
    const first = outside({ cuts: 1 });
    // The first reply is cut at 300 bytes, and every try after it brings nothing.
    let n = 0;
    const store = new ModelStore(dir, (url, init) => (n++ === 0 ? first.fetcher(url, init) : dead.fetcher(url, init)), now);
    await expect(all(await store.open("huggingface.co", FILE))).rejects.toThrow();
    expect(existsSync(join(dir, "huggingface.co", FILE))).toBe(false);
    const back = outside();
    expect((await all(await new ModelStore(dir, back.fetcher, now).open("huggingface.co", FILE))).equals(BYTES)).toBe(true);
    expect(back.asked).toEqual(["bytes=300-"]);
    // The reader has its last byte a moment before the part is made the file.
    await vi.waitFor(() => expect(readdirSync(join(dir, "huggingface.co", "onnx-community/small/resolve/main/onnx"))).toEqual(["model.onnx"]));
  });

  it("starts over when outside will not give the rest", async () => {
    const dir = folder();
    const first = outside({ cuts: 99, cutAfter: 0 });
    let n = 0;
    const cutOnce = outside({ cuts: 1 });
    await expect(all(await new ModelStore(dir, (url, init) => (n++ === 0 ? cutOnce.fetcher(url, init) : first.fetcher(url, init)), now).open("huggingface.co", FILE))).rejects.toThrow();
    const whole = outside({ ranges: false });
    expect((await all(await new ModelStore(dir, whole.fetcher, now).open("huggingface.co", FILE))).equals(BYTES)).toBe(true);
    expect(whole.asked).toEqual(["bytes=300-"]);
  });

  it("remembers a file a model does not have", async () => {
    const dir = folder();
    const out = outside({ status: 404 });
    const store = new ModelStore(dir, out.fetcher, now);
    expect(await store.open("huggingface.co", FILE)).toEqual({ kind: "none", status: 404 });
    expect(await store.open("huggingface.co", FILE)).toEqual({ kind: "none", status: 404 });
    expect(await new ModelStore(dir, out.fetcher, now).open("huggingface.co", FILE)).toEqual({ kind: "none", status: 404 });
    expect(out.asked).toHaveLength(1);
  });

  it("does not remember a refusal that may pass, or being unreachable", async () => {
    const dir = folder();
    const refused = outside({ status: 401 });
    expect(await new ModelStore(dir, refused.fetcher, now).open("huggingface.co", FILE)).toEqual({ kind: "none", status: 401 });
    const down: Fetcher = async () => { throw new Error("no network"); };
    expect(await new ModelStore(dir, down, now).open("huggingface.co", FILE)).toEqual({ kind: "none", status: 502 });
    expect((await all(await new ModelStore(dir, outside().fetcher, now).open("huggingface.co", FILE))).equals(BYTES)).toBe(true);
  });

  it("fetches only what a library would ask for", async () => {
    expect(keptPath("huggingface.co", FILE)).toBe(join("huggingface.co", FILE));
    expect(keptPath("cdn.jsdelivr.net", "npm/@huggingface/transformers@3.8.1/dist/ort-wasm-simd-threaded.jsep.wasm")).not.toBeNull();
    expect(keptPath("example.com", FILE)).toBeNull();
    expect(keptPath("huggingface.co", "a/../../keys.json")).toBeNull();
    expect(keptPath("huggingface.co", "a//b")).toBeNull();
    expect(keptPath("huggingface.co", "a/b.egg-part")).toBeNull();
    const out = outside();
    expect(await new ModelStore(folder(), out.fetcher, now).open("example.com", FILE)).toBeNull();
    expect(out.asked).toEqual([]);
  });

  it("fetches for Egg's own page only", () => {
    expect(fromEgg({ "sec-fetch-site": "same-origin" })).toBe(true);
    expect(fromEgg({})).toBe(true);
    expect(fromEgg({ "sec-fetch-site": "cross-site" })).toBe(false);
    expect(fromEgg({ "sec-fetch-site": "same-site" })).toBe(false);
  });

  it("reads a range header", () => {
    expect(rangeOf(undefined, 1000)).toBeNull();
    expect(rangeOf("bytes=0-0", 1000)).toEqual({ start: 0, end: 0 });
    expect(rangeOf("bytes=300-", 1000)).toEqual({ start: 300, end: 999 });
    expect(rangeOf("bytes=-100", 1000)).toEqual({ start: 900, end: 999 });
    expect(rangeOf("bytes=10-5000", 1000)).toEqual({ start: 10, end: 999 });
    expect(rangeOf("bytes=1000-", 1000)).toBe(false);
  });
});

describe("a model that cannot be kept", () => {
  it("is a file that failed, told to whoever asked, when its folder cannot be made", async () => {
    // A file stands where the folder should be.
    const dir = folder();
    const { writeFileSync } = await import("node:fs");
    writeFileSync(join(dir, "huggingface.co"), "");
    const store = new ModelStore(dir, outside().fetcher, now);
    expect(await store.open("huggingface.co", FILE)).toEqual({ kind: "none", status: 502 });
  });
});
