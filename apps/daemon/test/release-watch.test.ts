import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { onRelease } from "../src/release-watch.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const folder = () => join(mkdtempSync(join(tmpdir(), "egg-release-")), "release.json");
const release = (file: string, tag: string) => writeFileSync(file, JSON.stringify({ tag }));

describe("a daemon across a release", () => {
  it("starts again once, when the release changes", async () => {
    const file = folder();
    release(file, "release-1");
    let restarts = 0;
    const stop = onRelease(file, () => true, () => restarts++, 10);
    await wait(50);
    expect(restarts).toBe(0);
    release(file, "release-2");
    await wait(50);
    release(file, "release-3");
    await wait(50);
    expect(restarts).toBe(1);
    stop();
  });

  it("waits for a hatchling at work, and ignores a file half written", async () => {
    const file = folder();
    release(file, "release-1");
    let restarts = 0;
    let busy = true;
    const stop = onRelease(file, () => !busy, () => restarts++, 10);
    writeFileSync(file, "{");
    await wait(50);
    release(file, "release-2");
    await wait(50);
    expect(restarts).toBe(0);
    busy = false;
    await wait(50);
    expect(restarts).toBe(1);
    stop();
  });

  it("does nothing in staging, where there is no release", async () => {
    let restarts = 0;
    const stop = onRelease(folder(), () => true, () => restarts++, 10);
    await wait(50);
    expect(restarts).toBe(0);
    stop();
  });
});
