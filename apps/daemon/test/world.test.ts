import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { Router } from "../src/http/router.ts";
import { buildBrief } from "../src/runs/brief.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { eggTools } from "../src/runs/tools.ts";
import { Services } from "../src/services.ts";
import { worldCall, worldRoutes } from "../src/world/routes.ts";
import { WORLD_TOOL_SAYS } from "../src/world/tool.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const ID = "abcdefghijklmnop";
/** Small enough to go into a page as it is, so no test runs ffmpeg. */
const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(900, 7)]);
type Sent = { method: string; path: string; body?: Record<string, unknown>; auth: string | null };

/** A stand-in network that keeps one world as the real one would: versions go up, a stale write is refused, long lists are cut. */
async function setup(keys: Record<string, unknown> = { networkToken: "tok", networkAccount: { id: "a_ada", name: "ada" } }, cloud: Record<string, unknown> = { cloudUrl: "https://net.test", cloudToken: "t" }) {
  const egg = await newEgg();
  const sent: Sent[] = [];
  const worlds: Record<string, unknown>[] = [];
  const kept = { scene: { settings: { sky: "blank" }, blocks: [{ id: "floor", at: [0, -2.5, 0], size: [40, 5, 30] }], screens: [] } as Record<string, unknown>, version: 3 };
  const world = (body: Record<string, unknown> = {}) => ({ id: ID, owner: { id: "a_ada", name: "ada" }, name: "Gallery", about: "", kind: "room", size: "small", width: 40, length: 30, height: 20, visibility: "private", editors: [], scenes: [{ id: "main", name: "Main", version: kept.version }], start: "main", createdAt: "", updatedAt: "", ...body });
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const path = String(input).replace("https://net.test", "");
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    sent.push({ method, path, body, auth: (init?.headers as Record<string, string>)?.authorization ?? null });
    if (path === "/worlds/mine") return Response.json({ worlds });
    if (path === "/worlds" && method === "POST") { worlds.push(world(body)); return Response.json({ world: worlds.at(-1) }); }
    if (path === `/worlds/${ID}` && method === "GET") return Response.json({ world: world(), role: "owner", me: { id: "a_ada", name: "ada" } });
    if (path === `/worlds/${ID}` && method === "PATCH") return Response.json({ world: world(body) });
    if (path.startsWith(`/worlds/${ID}/scenes/`) && method === "GET") return path.endsWith("/main") ? Response.json(kept) : Response.json({ error: "No such scene" }, { status: 404 });
    if (path.startsWith(`/worlds/${ID}/scenes/`) && method === "PUT") {
      if (path.endsWith("/main") && body.base !== kept.version) return Response.json({ error: "Older than what is kept" }, { status: 409 });
      const blocks = ((body.scene.blocks ?? []) as unknown[]).slice(0, 2);
      const rules = ((body.scene.rules ?? []) as { do?: string }[]);
      const problems = [...(blocks.length < (body.scene.blocks ?? []).length ? [{ where: "blocks", message: "3 written, the first 2 kept" }] : []), ...rules.flatMap((r, i) => (r.do === "explode" ? [{ where: `rules[${i}].do`, message: '"explode" is not a do' }] : []))];
      if (problems.some((p) => p.where.startsWith("rules"))) return Response.json({ scene: kept.scene, version: kept.version, problems, refused: true });
      kept.scene = { ...body.scene, blocks };
      kept.version += 1;
      return Response.json({ scene: kept.scene, version: kept.version, problems });
    }
    return Response.json({ ok: true });
  }) as typeof fetch;
  const s = new Services(egg, { driver: new FakeDriver(), settings: settings as never, keys: { ...cloud, ...keys } as never, fetcher });
  const h = Object.values(egg.definition.hatchlings)[0]!;
  const cwd = mkdtempSync(join(tmpdir(), "egg-world-"));
  const tool = eggTools(s, { id: "run_1", hatchling: h, tree: null, cwd }).find((t) => t.name === "world")!;
  return { egg, s, sent, kept, tool, cwd, h };
}

describe("the world tool", () => {
  it("is offered to every hatchling, named in the brief, and says little", async () => {
    const { tool, egg, h } = await setup();
    expect(tool.description).toBe(WORLD_TOOL_SAYS);
    expect(WORLD_TOOL_SAYS.length).toBeLessThan(900);
    expect(tool.label({ action: "list" })).toBe("looking at your worlds");
    expect(tool.label({ action: "write" })).toBe("building a world");
    const brief = buildBrief(h, egg.definition, "");
    expect(brief).toContain("render, publish, world, creature, ask_user");
    expect(brief).toContain("load the build-a-world skill");
  });

  it("makes a world as the signed-in owner, once per name, and lists it with its address", async () => {
    const { tool, sent } = await setup();
    expect(await tool.handler({ action: "list" })).toBe("No worlds yet.");
    const made = await tool.handler({ action: "make", name: "Gallery", kind: "room", size: "small" });
    expect(made).toContain(`Made ${ID} "Gallery": a small room, 40 by 30 by 20 units, private, at https://net.test/w/${ID}`);
    expect(sent.find((x) => x.method === "POST")).toMatchObject({ path: "/worlds", auth: "Bearer tok", body: { name: "Gallery", kind: "room", size: "small" } });
    expect(await tool.handler({ action: "make", name: "gallery" })).toMatch(/^Not done\. The owner already has a world named "Gallery"/);
    expect(sent.filter((x) => x.method === "POST")).toHaveLength(1);
    expect(await tool.handler({ action: "list" })).toContain('Scenes: main "Main" (start)');
    expect(await tool.handler({ action: "make" })).toBe("Not done. Give a name.");
  });

  it("reads the start scene with the world's size, then writes it with the version it read", async () => {
    const { tool, sent, cwd } = await setup();
    const read = await tool.handler({ action: "read", world: ID });
    expect(read).toContain("a room of 40 by 30 by 20 units: x -20 to 20, z -15 to 15, y 0 to 20.");
    expect(read).toContain("Scene main, version 3, where a visit starts.");
    expect(read).toContain('{"id":"floor","at":[0,-2.5,0],"size":[40,5,30]}');
    expect(JSON.parse(readFileSync(join(cwd, ".make", "worlds", `${ID}.main.json`), "utf8")).blocks).toHaveLength(1);
    const wrote = await tool.handler({ action: "write", world: ID, name: "Hall", document: { blocks: [{ id: "floor" }, { id: "wall" }] } });
    expect(sent.at(-1)).toMatchObject({ method: "PUT", path: `/worlds/${ID}/scenes/main`, body: { base: 3, name: "Hall", scene: { blocks: [{ id: "floor" }, { id: "wall" }] } } });
    expect(wrote).toBe(`Written: scene main of "Gallery", version 4, at https://net.test/w/${ID}. Kept: 2 blocks. As kept, it is in .make/worlds/${ID}.main.json.`);
    // What it wrote is what it knows: the next write goes on from there, with no read between.
    await tool.handler({ action: "write", world: ID, document: { blocks: [] } });
    expect(sent.at(-1)!.body!.base).toBe(4);
  });

  it("never writes over a scene it has not read, and makes a new scene with no version", async () => {
    const { tool, sent } = await setup();
    expect(await tool.handler({ action: "write", world: ID, document: { blocks: [] } })).toBe("Not done. Read this scene first: it may hold what the owner built.");
    expect(sent.some((x) => x.method === "PUT")).toBe(false);
    expect(await tool.handler({ action: "write", world: ID, scene: "level-2", document: { blocks: [{ id: "a" }] } })).toContain("Written: scene level-2");
    expect(sent.at(-1)!.body).not.toHaveProperty("base");
    expect(await tool.handler({ action: "write", world: ID, scene: "main" })).toMatch(/^Not done\. Give the whole scene/);
    expect(await tool.handler({ action: "write", world: "nope", document: {} })).toBe("Not done. Give the world's id: list shows them.");
    expect(await tool.handler({ action: "read", world: ID, scene: "../x" })).toMatch(/^Not done\. A scene's id/);
  });

  it("says back what was cut and every problem, and a refused scene is not done", async () => {
    const { tool } = await setup();
    await tool.handler({ action: "read", world: ID });
    const cut = await tool.handler({ action: "write", world: ID, document: { blocks: [{ id: "a" }, { id: "b" }, { id: "c" }], rules: [] } });
    expect(cut).toContain("Kept: 2 of 3 blocks.");
    expect(cut).toContain("1 to fix, then write again:\n- blocks: 3 written, the first 2 kept");
    const refused = await tool.handler({ action: "write", world: ID, document: { blocks: [], rules: [{ when: "scene_start", do: "explode" }] } });
    expect(refused).toBe('Not done. The scene was not kept.\n1 to fix, then write again:\n- rules[0].do: "explode" is not a do');
  });

  it("is told when the scene changed since it was read", async () => {
    const { tool, kept } = await setup();
    await tool.handler({ action: "read", world: ID });
    kept.version = 9;
    expect(await tool.handler({ action: "write", world: ID, document: { blocks: [] } })).toBe("Not done. It changed since you read it: read it again.");
    await tool.handler({ action: "read", world: ID });
    expect(await tool.handler({ action: "write", world: ID, document: { blocks: [] } })).toContain("version 10");
  });

  it("writes from a file in its folder and nowhere else", async () => {
    const { tool, sent, cwd } = await setup();
    await tool.handler({ action: "read", world: ID });
    mkdirSync(join(cwd, "draft"));
    writeFileSync(join(cwd, "draft", "scene.json"), JSON.stringify({ blocks: [{ id: "stage" }] }));
    expect(await tool.handler({ action: "write", world: ID, file: "draft/scene.json" })).toContain("Kept: 1 blocks.");
    expect(sent.at(-1)!.body).toMatchObject({ scene: { blocks: [{ id: "stage" }] } });
    expect(await tool.handler({ action: "write", world: ID, file: "/etc/hosts" })).toBe("Not done. The file must be in your working folder.");
    writeFileSync(join(cwd, "draft", "bad.json"), "{ blocks: ");
    expect(await tool.handler({ action: "write", world: ID, file: "draft/bad.json" })).toMatch(/^Not done\. draft\/bad\.json is not JSON/);
  });

  it("puts a picture into a screen's page, and reads it back as a short name", async () => {
    const { tool, sent, egg, cwd } = await setup();
    writeFileSync(join(egg.dir, "files", "file_cat"), PNG);
    egg.db.run("INSERT INTO files (id, name, mime, size, at, source) VALUES ('file_cat', 'cat.png', 'image/png', ?, ?, 'made')", PNG.length, new Date().toISOString());
    await tool.handler({ action: "read", world: ID });
    const wrote = await tool.handler({ action: "write", world: ID, document: { screens: [{ id: "wall", html: '<img src="picture:file_cat"><img src="picture:file_none">' }] } });
    const html = (sent.at(-1)!.body!.scene as { screens: { html: string }[] }).screens[0]!.html;
    expect(html).toContain(`<img src="data:image/png;base64,${PNG.toString("base64")}">`);
    expect(wrote).toContain("- screens[0].html: picture:file_none is not a picture in the workspace");
    expect(existsSync(join(cwd, ".make", "worlds", `${ID}.main.json`))).toBe(true);
    const read = await tool.handler({ action: "read", world: ID });
    expect(read).not.toContain("base64");
    const name = /picture:kept-[0-9a-f]{10}/.exec(read)![0];
    await tool.handler({ action: "write", world: ID, document: { screens: [{ id: "wall", html: `<p>Cat</p><img src="${name}">` }] } });
    expect((sent.at(-1)!.body!.scene as { screens: { html: string }[] }).screens[0]!.html).toBe(`<p>Cat</p><img src="data:image/png;base64,${PNG.toString("base64")}">`);
    const long = await tool.handler({ action: "write", world: ID, document: { screens: [{ id: "wall", html: "x".repeat(60_001) }] } });
    expect(long).toContain("- screens[0].html: 60001 characters: a page is cut at 60000");
  });

  it("shrinks a large picture until the page fits", async () => {
    const { tool, sent, egg } = await setup();
    // A 640 by 480 bitmap of noise: 900 KB, which no page holds.
    const head = Buffer.alloc(54);
    head.write("BM"); head.writeUInt32LE(54 + 640 * 480 * 3, 2); head.writeUInt32LE(54, 10); head.writeUInt32LE(40, 14);
    head.writeInt32LE(640, 18); head.writeInt32LE(480, 22); head.writeUInt16LE(1, 26); head.writeUInt16LE(24, 28);
    const bmp = Buffer.concat([head, Buffer.from(Array.from({ length: 640 * 480 * 3 }, (_, i) => (i * 7919) % 251))]);
    writeFileSync(join(egg.dir, "files", "file_big"), bmp);
    egg.db.run("INSERT INTO files (id, name, mime, size, at, source) VALUES ('file_big', 'big.bmp', 'image/bmp', ?, ?, 'made')", bmp.length, new Date().toISOString());
    await tool.handler({ action: "read", world: ID });
    const wrote = await tool.handler({ action: "write", world: ID, document: { screens: [{ id: "wall", html: '<img src="picture:file_big" style="width:100%">' }] } });
    expect(wrote).not.toContain("to fix");
    const html = (sent.at(-1)!.body!.scene as { screens: { html: string }[] }).screens[0]!.html;
    expect(html).toMatch(/^<img src="data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]{1000,}" style="width:100%">$/);
    expect(html.length).toBeLessThanOrEqual(60_000);
    // ffmpeg is started several times here: with the whole suite running beside it that takes longer than a test is usually given.
  }, 60_000);

  it("changes a world's name, who sees it and where it starts, and removes a scene", async () => {
    const { tool, sent } = await setup();
    expect(await tool.handler({ action: "set", world: ID, public: true, start: "level-2" })).toContain("public, at https://net.test/w/");
    expect(sent.at(-1)).toMatchObject({ method: "PATCH", path: `/worlds/${ID}`, body: { visibility: "public", start: "level-2" } });
    expect(await tool.handler({ action: "set", world: ID })).toBe("Not done. Give name, about, public or start.");
    expect(await tool.handler({ action: "remove_scene", world: ID, scene: "level-2" })).toBe("Removed scene level-2.");
    expect(sent.at(-1)).toMatchObject({ method: "DELETE", path: `/worlds/${ID}/scenes/level-2` });
    expect(await tool.handler({ action: "remove_scene", world: ID })).toBe("Not done. Give the scene.");
  });

  it("does nothing when the owner is not signed in, or there is no cloud", async () => {
    const out = await setup({});
    expect(await out.tool.handler({ action: "list" })).toBe("Not done. The owner is not signed in: they sign in from Share, in the top bar at home.");
    expect(out.sent).toHaveLength(0);
    const none = await setup(undefined, {});
    expect(await none.tool.handler({ action: "make", name: "Gallery" })).toMatch(/^Not done\. No cloud is set up/);
  });
});

describe("the world page's calls through Egg", () => {
  /** One POST to the route, without a socket. */
  async function ask(r: Router, body: unknown): Promise<{ status: number; json: { ok: boolean; status: number; body: Record<string, unknown> } }> {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { url: "/api/world/call", method: "POST" });
    let status = 0, text = "";
    const res = { writableEnded: false, headersSent: false, writeHead(code: number) { status = code; this.headersSent = true; return this; }, end(t: string) { text = t; this.writableEnded = true; } };
    expect(await r.handle(req as never, res as never)).toBe(true);
    return { status, json: JSON.parse(text) };
  }

  it("lets through calls about worlds and nothing else", () => {
    expect(worldCall("GET", "/worlds")).toBe(true);
    expect(worldCall("GET", "/worlds/mine")).toBe(true);
    expect(worldCall("GET", "/worlds?q=tea%20room")).toBe(true);
    expect(worldCall("PUT", `/worlds/${ID}/scenes/level-2`)).toBe(true);
    expect(worldCall("DELETE", `/worlds/${ID}`)).toBe(true);
    expect(worldCall("GET", "/figures/mine")).toBe(true);
    expect(worldCall("PUT", "/figures/look")).toBe(true);
    for (const path of ["/sites/mine", "/account/visit", "/worldsx", "/figuresx", "/figures/../account", "/worlds/../account/visit", "/worlds/%2e%2e/sites", "/worlds//x", "/worlds/a#b", "https://else.test/worlds", "/worlds/a b", 7, undefined]) expect(worldCall("GET", path)).toBe(false);
    for (const method of ["get", "TRACE", "CONNECT", "", null]) expect(worldCall(method, "/worlds")).toBe(false);
  });

  it("forwards as the signed-in owner and always answers", async () => {
    const { s, sent } = await setup();
    const r = new Router();
    worldRoutes(r, () => s);
    const made = await ask(r, { method: "POST", path: "/worlds", body: { name: "Den", kind: "room", size: "small" } });
    expect(made).toMatchObject({ status: 200, json: { ok: true, status: 200, body: { world: { name: "Den" } } } });
    expect(sent.at(-1)).toMatchObject({ method: "POST", path: "/worlds", auth: "Bearer tok", body: { name: "Den" } });
    expect(await ask(r, { method: "GET", path: `/worlds/${ID}/scenes/none` })).toMatchObject({ status: 200, json: { ok: false, status: 404, body: { error: "No such scene" } } });
    const before = sent.length;
    expect(await ask(r, { method: "GET", path: "/sites/mine" })).toMatchObject({ status: 200, json: { ok: false, status: 400 } });
    expect(sent).toHaveLength(before);
    const out = await setup({});
    const r2 = new Router();
    worldRoutes(r2, () => out.s);
    expect(await ask(r2, { method: "GET", path: "/worlds/mine" })).toMatchObject({ json: { ok: false, status: 401, body: { error: "Sign in first" } } });
  });
});
