import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error plain JS, run by Electron
import { inUse, latest, prune } from "../latest.js";
// @ts-expect-error plain JS, run by Electron
import { BARE_PATH, countPackages, envFor, majorsOf, missing, needed, pnpmProgress, WEIGHTS } from "../setup.js";
// @ts-expect-error plain JS, run at pack time
import { files } from "../standalone.js";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const majors = { node: 26, pnpm: 10 };
const dirs: string[] = [];
const tmp = () => { const d = mkdtempSync(join(tmpdir(), "opal-setup-")); dirs.push(d); return d; };
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const place = (rt: string, kind: string, v: string) => { mkdirSync(join(rt, `${kind}-${v}`), { recursive: true }); symlinkSync(`${kind}-${v}`, join(rt, kind)); };

describe("first run", () => {
  it("needs everything on a bare Mac, and nothing but the code after a new build", async () => {
    const root = tmp(), rt = tmp(), chromeDir = tmp();
    const o = { root, rt, majors, path: BARE_PATH, bare: true, chromeDir, app: { build: "b2" } };
    expect((await needed(o)).steps).toEqual({ code: true, node: true, pnpm: true, git: true, chrome: true, packages: true, page: false });
    for (const [k, v] of [["node", "26.1.0"], ["pnpm", "10.34.9"], ["git", "2.56.1"]]) place(rt, k, v);
    mkdirSync(join(chromeDir, "Google Chrome.app"));
    writeFileSync(join(root, ".opal-build"), "b1\n");
    expect((await needed(o)).steps).toEqual({ code: true, node: false, pnpm: false, git: false, chrome: false, packages: true, page: false });
    writeFileSync(join(root, ".opal-build"), "b2\n");
    mkdirSync(join(root, "node_modules", ".pnpm"), { recursive: true });
    writeFileSync(join(root, "pnpm-lock.yaml"), "lock\n");
    writeFileSync(join(root, "node_modules", ".pnpm", "lock.yaml"), "lock\n");
    expect(missing(await needed(o))).toEqual([]);
  });

  it("names what a bare folder lacks, its page included", async () => {
    const root = tmp(), rt = tmp(), chromeDir = tmp();
    writeFileSync(join(root, "pnpm-lock.yaml"), "lock\n");
    expect(missing(await needed({ root, rt, majors, path: BARE_PATH, bare: true, chromeDir })))
      .toEqual(["Node", "pnpm", "git", "Google Chrome", "Opal's packages", "Opal's page"]);
    expect(majorsOf(ROOT)).toEqual({ node: 26, pnpm: 10 });
  });

  it("runs the daemon on its own Node, pnpm and git, then the user's PATH, with Chrome where it put it", async () => {
    const root = tmp(), rt = tmp(), chromeDir = tmp();
    const o = { root, rt, majors, path: BARE_PATH, bare: true, chromeDir, app: { build: "b" } };
    const n = await needed(o);
    expect(n.node).toBe(join(rt, "node/bin/node"));
    expect(n.pnpm).toEqual([join(rt, "node/bin/node"), join(rt, "pnpm/bin/pnpm.cjs")]);
    const env = envFor(o, n);
    expect(env.PATH).toBe(`${join(rt, "node/bin")}:${join(rt, "bin")}:${join(rt, "git/bin")}:${BARE_PATH}`);
    expect(env.GIT_EXEC_PATH).toBe(join(rt, "git/libexec/git-core"));
    expect(env.EGG_LOGINS_CHROME).toBe(join(chromeDir, "Google Chrome.app/Contents/MacOS/Google Chrome"));
  });
});

describe("the newest", () => {
  const answers: Record<string, unknown> = {
    "https://nodejs.org/dist/index.json": [
      { version: "v27.0.0-rc.1", files: ["osx-arm64-tar"] },
      { version: "v26.3.1", files: ["osx-arm64-tar"] },
      { version: "v25.9.0", files: ["osx-arm64-tar"] },
    ],
    "https://nodejs.org/dist/v26.3.1/SHASUMS256.txt": "aa  node-v26.3.1-darwin-x64.tar.gz\nbb  node-v26.3.1-darwin-arm64.tar.gz\n",
    "https://registry.npmjs.org/pnpm/latest-10": { version: "10.34.9", dist: { tarball: "https://t/pnpm.tgz", integrity: "sha512-x" } },
    "https://api.github.com/repos/desktop/dugite-native/releases/latest": {
      tag_name: "v2.56.1", assets: [{ name: "dugite-native-v2.56.1-abc-macOS-arm64.tar.gz", browser_download_url: "https://g/git.tgz", digest: "sha256:cc" }],
    },
  };
  const get = async (url: string) => ({ ok: url in answers, status: 404, json: async () => answers[url], text: async () => answers[url] });

  it("takes the newest stable of each, within the majors Opal asks for", async () => {
    expect(await latest(["node", "pnpm", "git"], { get, arch: "arm64", majors })).toEqual({
      node: { version: "26.3.1", url: "https://nodejs.org/dist/v26.3.1/node-v26.3.1-darwin-arm64.tar.gz", check: { sha256: "bb" }, strip: 1 },
      pnpm: { version: "10.34.9", url: "https://t/pnpm.tgz", check: { integrity: "sha512-x" }, strip: 1 },
      git: { version: "2.56.1", url: "https://g/git.tgz", check: { sha256: "cc" }, strip: 0 },
    });
    await expect(latest(["node"], { get, arch: "arm64", majors: { node: 28, pnpm: 10 } })).rejects.toThrow("No Node 28");
  });

  it("keeps only the versions in use", async () => {
    const rt = tmp();
    place(rt, "node", "26.3.1");
    mkdirSync(join(rt, "node-26.1.0"));
    await prune(rt);
    expect(inUse(rt)).toEqual({ node: "26.3.1", pnpm: null, git: null });
    expect(() => mkdirSync(join(rt, "node-26.1.0"))).not.toThrow();
  });
});

describe("progress and packing", () => {
  it("reads pnpm's progress as a share of the lockfile's packages, never past 97% before it exits", () => {
    const total = countPackages(join(ROOT, "pnpm-lock.yaml"));
    expect(total).toBeGreaterThan(100);
    const read = pnpmProgress(4);
    expect(read.line("not json")).toBeNull();
    read.line(JSON.stringify({ name: "pnpm:progress", status: "fetched" }));
    expect(read.line(JSON.stringify({ name: "pnpm:progress", status: "imported" }))).toBeCloseTo(0.97 / 4);
    for (let i = 0; i < 9; i++) read.line(JSON.stringify({ name: "pnpm:progress", status: "found_in_store" }));
    expect(read.line("{}")).toBe(0.97);
    read.line(JSON.stringify({ level: "error", message: "ERR_PNPM_X" }));
    expect(read.error).toBe("ERR_PNPM_X");
    expect(Object.values(WEIGHTS).reduce((a: number, b) => a + (b as number), 0)).toBe(100);
  });

  it("packs Opal's code without the docs, the tests or the dev scripts", () => {
    const list: string[] = files(ROOT);
    expect(list).toContain("apps/daemon/src/main.ts");
    expect(list).toContain("apps/daemon/skills/skills/opal-capabilities/SKILL.md");
    expect(list).toContain("pnpm-lock.yaml");
    expect(list).toContain("apps/web/package.json");
    expect(list.filter((f) => /^docs\/|^scripts\/|^\.claude\/|\/test\/|\.test\.ts$|^AGENTS\.md$|^apps\/web\/src\/|^apps\/desktop\/(?!package\.json)/.test(f))).toEqual([]);
  });
});
