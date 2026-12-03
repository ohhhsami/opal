// The OS sandbox is one per process. Each run must still be let write its own folder, whichever run came first.
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { prepareSpawner } from "../src/runs/sandbox.ts";

// Outside the temporary folder, which every run may write.
const root = join(import.meta.dirname, "..", ".staging-sandbox");
const a = join(root, "trees", "h_first");
const b = join(root, "trees", "h_first.b1");

async function write(cwd: string, file: string): Promise<number | null> {
  const spawner = await prepareSpawner(cwd, [], true, () => undefined);
  if (!spawner.sandboxed) return -1;
  const child = spawner.spawn({ command: "/bin/sh", args: ["-c", `echo hi > ${JSON.stringify(file)}`], cwd, env: process.env, signal: new AbortController().signal });
  child.stdout.resume();
  const code = await new Promise<number | null>((r) => child.on("exit", (c: number | null) => r(c)));
  spawner.release();
  return code;
}

describe.runIf(process.platform === "darwin")("the sandbox around a run", () => {
  mkdirSync(a, { recursive: true });
  mkdirSync(b, { recursive: true });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("lets each run write its own folder, not only the first run", async () => {
    expect(await write(a, join(a, "one.json"))).toBe(0);
    expect(await write(b, join(b, "two.json"))).toBe(0);
    expect(existsSync(join(b, "two.json"))).toBe(true);
  });

  it("keeps a run out of another run's folder", async () => {
    expect(await write(b, join(a, "three.json"))).not.toBe(0);
    expect(existsSync(join(a, "three.json"))).toBe(false);
  });
});

describe("an agent process that ends before its input is written", () => {
  it("does not take the daemon down with a broken pipe", async () => {
    const spawner = await prepareSpawner(root, [], false, () => undefined);
    const child = spawner.spawn({ command: "/bin/sh", args: ["-c", "sleep 0.1; exit 1"], env: process.env, signal: new AbortController().signal });
    child.stdout.resume();
    // More than the pipe holds, so some is still to be written when the process ends. An unhandled "error" on
    // the pipe would fail this test as an uncaught exception.
    child.stdin.write(Buffer.alloc(1 << 20));
    expect(await new Promise<number | null>((r) => child.on("exit", (c: number | null) => r(c)))).toBe(1);
    child.stdin.write("more\n");
    await new Promise((r) => setTimeout(r, 200));
    spawner.release();
  });
});
