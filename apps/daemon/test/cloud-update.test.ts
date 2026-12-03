// Updating the cloud worker from Settings (plan/09-cloud-halves.md, "Updating the worker"): which build this copy
// carries, the comparison with what the worker says, and the route, against a stand-in for the deploy.
import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { CloudBuild, cloudBuild, cloudFiles, needsUpdate } from "../src/cloud/build.ts";
import { cloudRoutes } from "../src/cloud/routes.ts";
import { CloudSetup } from "../src/cloud/setup.ts";
import { Router } from "../src/http/router.ts";

describe("which build the worker is, against this copy's", () => {
  it("offers nothing for the same build", () => {
    expect(needsUpdate("abc123", { providers: ["openai"], build: "abc123" })).toBe(false);
  });
  it("offers an update for another build", () => {
    expect(needsUpdate("abc123", { providers: [], build: "0ld0ld" })).toBe(true);
  });
  it("offers an update for a worker too old to say", () => {
    expect(needsUpdate("abc123", { providers: ["openai"] })).toBe(true);
    expect(needsUpdate("abc123", { providers: [], build: null })).toBe(true);
  });
  it("knows nothing from an answer that is not the worker's", () => {
    for (const answer of [null, "ok", {}, { build: "abc123" }, { error: "unauthorized" }]) expect(needsUpdate("abc123", answer)).toBe(null);
  });
});

describe("the build this copy carries", () => {
  function copy(): { root: string; put: (path: string, text: string) => void } {
    const root = mkdtempSync(join(tmpdir(), "egg-build-"));
    const put = (path: string, text: string) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };
    put("apps/cloud/src/index.ts", 'import { A } from "@egg/schema";\nimport { look } from "../../../packages/shell/src/look.ts";\nexport default { A, look };\n');
    put("apps/cloud/src/index.test.ts", "// a test");
    put("apps/cloud/container/bootstrap.sh", "echo build");
    put("apps/cloud/wrangler.jsonc", "{}");
    put("apps/cloud/test/a.test.ts", "// a test");
    put("packages/schema/package.json", JSON.stringify({ exports: { ".": "./src/index.ts" } }));
    put("packages/schema/src/index.ts", 'export * from "./a.ts";\n');
    put("packages/schema/src/a.ts", "export const A = 1;\n");
    put("packages/schema/src/unused.ts", "export const B = 2;\n");
    put("packages/shell/src/look.ts", 'import pack from "./pack.json";\nexport const look = pack;\n');
    put("packages/shell/src/pack.json", "{}");
    put("packages/shell/src/room.ts", "export const room = 1;\n");
    return { root, put };
  }

  it("is made of the worker's own files and what they import, and of nothing else", () => {
    const { root } = copy();
    expect([...cloudFiles(root).keys()]).toEqual([
      "apps/cloud/container/bootstrap.sh", "apps/cloud/src/index.ts", "apps/cloud/wrangler.jsonc",
      "packages/schema/src/a.ts", "packages/schema/src/index.ts", "packages/shell/src/look.ts", "packages/shell/src/pack.json",
    ]);
  });

  it("changes when one of those files does, and only then", () => {
    const { root, put } = copy();
    const first = cloudBuild(root);
    expect(first).toMatch(/^[0-9a-f]{12}$/);
    expect(cloudBuild(root)).toBe(first);
    put("packages/shell/src/room.ts", "export const room = 2;\n");
    put("packages/schema/src/unused.ts", "export const B = 3;\n");
    put("apps/cloud/test/a.test.ts", "// another test");
    expect(cloudBuild(root)).toBe(first);
    put("packages/shell/src/pack.json", '{"a":1}');
    const second = cloudBuild(root);
    expect(second).not.toBe(first);
    put("apps/cloud/container/bootstrap.sh", "echo build again");
    expect(cloudBuild(root)).not.toBe(second);
  });

  it("is the same in both copies of Egg", () => {
    expect(cloudBuild(copy().root)).toBe(cloudBuild(copy().root));
  });

  it("covers this repository's worker", () => {
    const files = [...cloudFiles().keys()];
    for (const path of ["apps/cloud/src/index.ts", "apps/cloud/container/bootstrap.sh", "apps/cloud/world/main.ts", "apps/cloud/wrangler.jsonc", "packages/schema/src/cloud.ts"]) expect(files).toContain(path);
    expect(files.some((f) => f.includes("node_modules") || f.endsWith(".test.ts") || f.startsWith("apps/daemon"))).toBe(false);
  });
});

/** A worker that says whatever build is in `worker.build`, to the bearer "t" only. */
function standIn(worker: { build?: string | null; down?: boolean }) {
  const asked: { url: string; auth: string | null }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    asked.push({ url, auth: new Headers(init.headers).get("authorization") });
    if (worker.down) throw new Error("fetch failed");
    if (new Headers(init.headers).get("authorization") !== "Bearer t") return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
    return new Response(JSON.stringify({ providers: ["openai"], ...(worker.build === undefined ? {} : { build: worker.build }) }), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  return { asked, fetcher };
}

describe("asking the worker", () => {
  const keys = { cloudUrl: "https://cloud.test/", cloudToken: "t" };
  it("asks GET /keys with the token, and remembers the answer", async () => {
    const worker: { build?: string | null } = { build: "new1" };
    const { asked, fetcher } = standIn(worker);
    const build = new CloudBuild({ keys: () => keys, fetcher, mine: () => "new1" });
    expect(build.update).toBe(null);
    expect(await build.check()).toBe(false);
    expect(asked).toEqual([{ url: "https://cloud.test/keys", auth: "Bearer t" }]);
    worker.build = "old0";
    expect(await build.check()).toBe(true);
    delete worker.build;
    expect(await build.check()).toBe(true);
    expect(build.update).toBe(true);
  });
  it("offers nothing on a guess: no cloud, a refusal, no answer", async () => {
    const none = standIn({ build: "old0" });
    expect(await new CloudBuild({ keys: () => ({}), fetcher: none.fetcher, mine: () => "new1" }).check()).toBe(null);
    expect(none.asked).toEqual([]);
    expect(await new CloudBuild({ keys: () => ({ ...keys, cloudToken: "wrong" }), fetcher: standIn({ build: "old0" }).fetcher, mine: () => "new1" }).check()).toBe(null);
    expect(await new CloudBuild({ keys: () => keys, fetcher: standIn({ down: true }).fetcher, mine: () => "new1" }).check()).toBe(null);
  });
});

describe("Update, from Settings", () => {
  type Answer = { status: number; json: { cloudSetup: { status: string; step: string; detail: string }; cloudUpdate: boolean; error?: string } };
  async function ask(r: Router, method: string, url: string): Promise<Answer> {
    const req = Object.assign(Readable.from([]), { url, method });
    let status = 0, text = "";
    const res = { writableEnded: false, headersSent: false, writeHead(code: number) { status = code; this.headersSent = true; return this; }, end(t: string) { text = t; this.writableEnded = true; } };
    expect(await r.handle(req as never, res as never)).toBe(true);
    return { status, json: JSON.parse(text) };
  }

  /**
   * The app's side with a stand-in for the deploy: a script that notes how it was called and, when it goes well,
   * leaves the build this copy carries where the stand-in worker reads its own from.
   */
  function world(options: { connected?: boolean; deployed?: string; fails?: boolean } = {}) {
    const dir = mkdtempSync(join(tmpdir(), "egg-update-"));
    const at = join(dir, "build"), mode = join(dir, "mode");
    writeFileSync(at, options.deployed ?? "old0");
    const script = options.fails
      ? `printf '%s' "$1" > '${mode}'; printf "\\n== Cloudflare sign-in\\n"; echo "Stopped: Not signed in to Cloudflare." >&2; exit 1`
      : `printf '%s' "$1" > '${mode}'; printf "\\n== Cloudflare sign-in\\nSigned in.\\n\\n== Deploying\\nUploaded\\n"; printf 'new1' > '${at}'`;
    const asked: string[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      asked.push(`${new Headers(init.headers).get("authorization")} ${url}`);
      return new Response(JSON.stringify({ providers: [], build: readFileSync(at, "utf8") }), { headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const setup = new CloudSetup(["bash", "-c", script, "deploy"]);
    const build = new CloudBuild({ keys: () => (options.connected === false ? {} : { cloudUrl: "https://cloud.test", cloudToken: "t" }), fetcher, mine: () => "new1" });
    let changed = 0;
    const r = new Router();
    cloudRoutes(r, { setup, build, status: async () => ({ cloudSetup: setup.state, cloudUpdate: build.update === true }), changed: () => { changed++; } });
    const ended = async () => { for (let i = 0; i < 400 && (setup.state.status === "running" || build.update === null); i++) await new Promise((ok) => setTimeout(ok, 10)); };
    return { r, setup, build, asked, ended, changed: () => changed, mode: () => readFileSync(mode, "utf8"), deployed: () => readFileSync(at, "utf8") };
  }

  it("is offered when the worker is another build, and not when it is the same", async () => {
    expect((await ask(world().r, "GET", "/api/cloud/build")).json.cloudUpdate).toBe(true);
    expect((await ask(world({ deployed: "new1" }).r, "GET", "/api/cloud/build")).json.cloudUpdate).toBe(false);
  });

  it("runs the deploy as an update, shows how it goes, and ends with nothing more to offer", async () => {
    const w = world();
    await ask(w.r, "GET", "/api/cloud/build");
    const begun = await ask(w.r, "POST", "/api/cloud/update");
    expect(begun).toMatchObject({ status: 200, json: { cloudSetup: { status: "running" }, cloudUpdate: false } });
    await w.ended();
    expect(w.mode()).toBe("update");
    expect(w.deployed()).toBe("new1");
    expect(w.changed()).toBe(1);
  });

  it("asks the worker again once the deploy has ended", async () => {
    const w = world();
    await ask(w.r, "POST", "/api/cloud/update");
    await w.ended();
    expect(w.setup.state).toEqual({ status: "done", step: "Connected", detail: "" });
    expect(w.build.update).toBe(false);
    expect(w.asked.at(-1)).toBe("Bearer t https://cloud.test/keys");
  });

  it("says where it stopped and why, and still offers it", async () => {
    const w = world({ fails: true });
    await ask(w.r, "POST", "/api/cloud/update");
    await w.ended();
    expect(w.setup.state).toEqual({ status: "failed", step: "Cloudflare sign-in", detail: "Not signed in to Cloudflare." });
    expect(w.changed()).toBe(0);
    expect(w.deployed()).toBe("old0");
    expect((await ask(w.r, "GET", "/api/cloud/build")).json).toMatchObject({ cloudSetup: { status: "failed" }, cloudUpdate: true });
  });

  it("does not start a second deploy while one runs", async () => {
    const w = world();
    const [a, b] = await Promise.all([ask(w.r, "POST", "/api/cloud/update"), ask(w.r, "POST", "/api/cloud/update")]);
    expect([a.json.cloudSetup.status, b.json.cloudSetup.status]).toEqual(["running", "running"]);
    await w.ended();
    expect(w.changed()).toBe(1);
  });

  it("is refused when no cloud is connected: that is Set up", async () => {
    const w = world({ connected: false });
    expect(await ask(w.r, "POST", "/api/cloud/update")).toMatchObject({ status: 409, json: { error: "Set the cloud up first" } });
    expect(w.setup.state.status).toBe("idle");
  });

  it("leaves Set up as it was: no mode, then connected", async () => {
    const w = world();
    await ask(w.r, "POST", "/api/cloud/setup");
    await w.ended();
    expect(w.mode()).toBe("");
    expect(w.changed()).toBe(1);
    expect(w.build.update).toBe(false);
  });
});
