import { describe, expect, it } from "vitest";
import { generated } from "../scripts/embed.ts";
import { streamToR2 } from "../src/machine/backup.ts";
import { ENTRYPOINT, FIRST_ENTRYPOINT, MANAGED_IMAGE } from "../src/machine/env.ts";
import { IMAGE_FILES, RECIPE } from "../src/machine/image.ts";
import { IMAGE_KEY, Machine } from "../src/machine/machine.ts";
import { setMeta } from "../src/store/sql.ts";
import { clearedLogins, openedLogins, rememberLogin } from "../src/store/browser-logins.ts";
import { memoryDb } from "./db.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const streamOf = (...chunks: Uint8Array[]) => new ReadableStream<Uint8Array>({ start(c) { for (const x of chunks) c.enqueue(x); c.close(); } });
const drain = async (stream: ReadableStream<Uint8Array>) => new TextDecoder().decode(await new Response(stream).arrayBuffer());

/** R2, as far as backups use it: multipart uploads, get and delete. */
function fakeBucket() {
  const objects = new Map<string, Uint8Array>();
  const sizes: number[][] = [];
  const bucket = {
    async createMultipartUpload(key: string) {
      const parts: Uint8Array[] = [];
      return {
        async uploadPart(n: number, data: Uint8Array) { parts[n - 1] = data.slice(); return { partNumber: n, etag: String(n) }; },
        async complete() { sizes.push(parts.map((p) => p.length)); objects.set(key, Uint8Array.from(parts.flatMap((p) => [...p]))); },
        async abort() { parts.length = 0; },
      };
    },
    async get(key: string) { const o = objects.get(key); return o ? { body: streamOf(o) } : null; },
    async delete(key: string) { objects.delete(key); },
  };
  return { bucket: bucket as unknown as R2Bucket, objects, sizes };
}

/** A container that keeps a tiny disk: enough of exec to follow a build, a backup and a restore. */
function fakeContainer(options: { buildCode?: string } = {}) {
  const disk = new Map<string, string>();
  const starts: Record<string, unknown>[] = [];
  const snapshots: Map<string, string>[] = [];
  const state = { running: false, builds: 0, trusted: 0 };
  const result = (code: number, out = "", err = "") => ({
    pid: 1, exitCode: Promise.resolve(code), stdout: streamOf(bytes(out)), stderr: streamOf(bytes(err)),
    output: async () => ({ exitCode: code, stdout: bytes(out).buffer, stderr: bytes(err).buffer }),
  });
  const container = {
    get running() { return state.running; },
    images: {},
    start(opts: Record<string, unknown>) {
      starts.push(opts);
      state.running = true;
      disk.clear();
      const snap = opts.containerSnapshot as { id: string } | undefined;
      if (snap) for (const [k, v] of snapshots[Number(snap.id)]!) disk.set(k, v);
    },
    async destroy() { state.running = false; disk.clear(); },
    async setInactivityTimeout() {},
    async interceptOutboundHttps() {}, async interceptOutboundHttp() {}, async interceptAllOutboundHttp() {},
    async snapshotContainer() { snapshots.push(new Map(disk)); return { id: String(snapshots.length - 1), size: disk.size }; },
    async exec(command: string[], opts: { stdin?: ReadableStream<Uint8Array>; cwd?: string } = {}) {
      const [bin, flag, script, , path] = command;
      // As on the real platform: a command cannot start in a folder that is not there yet.
      if (opts.cwd === "/workspace" && !disk.has("/run/egg-built")) throw new Error("Command could not be started because its working directory could not be entered.");
      if (bin === "cat" && command[1] === "/run/egg-built") return disk.has("/run/egg-built") ? result(0, disk.get("/run/egg-built")) : result(1);
      if (bin === "cat") return disk.has(command[1]!) ? result(0, disk.get(command[1]!)) : result(1);
      if (bin === "bash" && flag === "-c" && script!.includes('cat > "$1"')) { disk.set(path!, await drain(opts.stdin!)); return result(0); }
      if (bin === "bash" && flag === "-c" && script!.includes("egg-building")) { state.builds++; disk.set("/run/egg-built", `${options.buildCode ?? "0"}\n`); return result(0); }
      if (bin === "tail") return result(0, "E: Unable to locate package chromium");
      if (bin === "rm") { for (const p of command.slice(2)) disk.delete(p); return result(0); }
      if (bin?.endsWith("egg-trust")) { state.trusted++; return result(0); }
      if (bin === "tar" && command.includes("-cf")) return result(0, JSON.stringify([...disk.entries()].filter(([k]) => k.startsWith("/workspace/"))));
      if (bin === "tar" && command.includes("-xf")) { for (const [k, v] of JSON.parse(await drain(opts.stdin!)) as [string, string][]) disk.set(k, v); return result(0); }
      if (bin === "stat") return disk.has(command[3]!) ? result(0, `regular file\t${disk.get(command[3]!)!.length}\n`) : result(1);
      return result(0);
    },
  };
  return { container, disk, starts, state };
}

function machine(options: { buildCode?: string } = {}) {
  const fake = fakeContainer(options);
  const r2 = fakeBucket();
  const notes: string[] = [];
  const ctx = { container: fake.container, exports: { Outbound: () => ({}) } } as unknown as DurableObjectState;
  const env = { WORKSPACES: r2.bucket, EGG_INSTANCE: "standard-2" } as unknown as Env;
  const db = memoryDb();
  const m = new Machine(ctx, env, db, "h_prices", () => "claude-opus-5-5", (kind, text) => notes.push(`${kind}: ${text}`));
  return { m, db, ...fake, ...r2, notes };
}

describe("storing a stream of unknown length", () => {
  it("uploads equal parts and a shorter last one", async () => {
    const { bucket, objects, sizes } = fakeBucket();
    const size = await streamToR2(bucket, "k", streamOf(bytes("abcdefg"), bytes("hij"), bytes("k")), 4);
    expect(size).toBe(11);
    expect(sizes[0]).toEqual([4, 4, 3]);
    expect(new TextDecoder().decode(objects.get("k"))).toBe("abcdefghijk");
  });
  it("stores an empty stream as an empty object", async () => {
    const { bucket, objects } = fakeBucket();
    expect(await streamToR2(bucket, "k", streamOf(), 4)).toBe(0);
    expect(objects.get("k")?.length).toBe(0);
  });
});

describe("a machine with no image of its own", () => {
  it("starts from the plain image, builds itself once, and is snapshotted", async () => {
    const t = machine();
    expect(await t.m.wake()).toBe("image");
    expect(t.starts[0]).toMatchObject({ image: MANAGED_IMAGE, entrypoint: FIRST_ENTRYPOINT, enableInternet: false });
    for (const path of Object.keys(IMAGE_FILES)) expect(t.disk.get(path)).toBe(IMAGE_FILES[path]);
    expect(t.state).toMatchObject({ builds: 1, trusted: 1 });
    expect(t.m.state.baseImage).toBe(IMAGE_KEY);
    expect(t.m.state.snapshot?.image).toBe(IMAGE_KEY);
    expect(t.notes.some((n) => n.includes("Building the machine"))).toBe(true);
  });

  it("never snapshots or backs up temporary sign-ins, including while waiting to clean up", async () => {
    const t = machine();
    await t.m.wake();
    const previous = t.m.state.snapshot;
    const login = { site: "shop.example", domains: ["shop.example"], origins: ["https://shop.example"] };
    await t.m.withDisk(async () => {
      rememberLogin(t.db, login);
      rememberLogin(t.db, { ...login, origins: [] });
    });
    expect(openedLogins(t.db)).toEqual([login]);
    expect(await t.m.snapshot()).toBe(false);
    expect(await t.m.save()).toBe(false);
    expect(await t.m.sleep()).toBe(false);
    expect(t.m.state.snapshot).toEqual(previous);
    expect(t.objects.size).toBe(0);
    clearedLogins(t.db);
    expect(await t.m.sleep()).toBe(true);
    expect(t.objects.size).toBe(1);
  });

  it("comes back from its snapshot without building again", async () => {
    const t = machine();
    await t.m.wake();
    await t.m.sleep();
    expect(t.m.running).toBe(false);
    expect(await t.m.wake()).toBe("snapshot");
    expect(t.starts[1]).toMatchObject({ entrypoint: ENTRYPOINT, containerSnapshot: { id: expect.any(String) } });
    expect(t.starts[1]).not.toHaveProperty("image");
    expect(t.state.builds).toBe(1);
  });

  it("keeps the workspace in storage and brings it back onto a rebuilt machine", async () => {
    const t = machine();
    await t.m.wake();
    await t.m.write("/workspace/library/prices.csv", "a,b\n1,2");
    await t.m.backup();
    expect([...t.objects.keys()][0]).toMatch(/^h\/h_prices\/backups\/\d+\.tar\.zst$/);
    // Back to nothing: no snapshot, so the next start builds again and restores the workspace.
    await t.m.reset();
    expect(await t.m.wake()).toBe("image+backup");
    expect(t.disk.get("/workspace/library/prices.csv")).toBe("a,b\n1,2");
    expect(t.state.builds).toBe(2);
    expect(await t.m.stat("/workspace/library/prices.csv")).toEqual({ file: true, size: 7 });
  });

  it("brings a machine that was running through a deploy up to date, in place", async () => {
    const t = machine();
    await t.m.wake();
    // A newer worker: the machine is still up, built from other files, and the object has just restarted.
    t.disk.set("/opt/egg/built-from", "cloudflare/debian-trixie#older");
    t.disk.set("/opt/egg/bin/egg-run", "an older script");
    t.disk.set("/workspace/library/kept.txt", "still here");
    setMeta(t.db, "machine", { ...t.m.state, baseImage: "cloudflare/debian-trixie#older" });
    expect(await t.m.wake()).toBe("image");
    expect(t.state.builds).toBe(2);
    expect(t.starts).toHaveLength(1);
    expect(t.disk.get("/opt/egg/bin/egg-run")).toBe(IMAGE_FILES["/opt/egg/bin/egg-run"]);
    expect(t.disk.get("/opt/egg/built-from")).toBe(IMAGE_KEY);
    expect(t.disk.get("/workspace/library/kept.txt")).toBe("still here");
    expect(t.notes.some((n) => n.includes("up to date"))).toBe(true);
    expect(t.m.state.baseImage).toBe(IMAGE_KEY);
  });

  it("says why when the build fails, and will try again from the start", async () => {
    const t = machine({ buildCode: "100" });
    await expect(t.m.wake()).rejects.toThrow(/could not be built \(exit 100\).*chromium/);
    expect(t.disk.has("/run/egg-built")).toBe(false);
    expect(t.m.state.baseImage).toBeNull();
    // Nothing was built, so there is nothing to save: going to sleep just stops it, rather than keeping it up.
    expect(await t.m.sleep()).toBe(true);
    expect(t.m.running).toBe(false);
    expect(t.objects.size).toBe(0);
  });
});

describe("the files a machine is built from", () => {
  it("are the ones in container/, so a change there cannot be forgotten", () => {
    expect(generated).toContain(`export const RECIPE = ${JSON.stringify(RECIPE)};`);
    expect(Object.keys(IMAGE_FILES)).toContain("/opt/egg/bootstrap.sh");
    expect(IMAGE_FILES["/opt/egg/bin/egg-entry"]).toContain("egg-trust");
  });
});
