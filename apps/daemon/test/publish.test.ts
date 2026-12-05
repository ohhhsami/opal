import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { gameBuilds } from "../src/game-builds.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { markdownToHtml } from "../src/publish/markdown.ts";
import { publish, shelf, visitUrl } from "../src/publish/publish.ts";
import { candidates, gather } from "../src/publish/sources.ts";
import { eggTools } from "../src/runs/tools.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const SITE = "abcdefghijklmnop";

/** An egg with a website page and a text file, and a stand-in network that records what it is sent. */
async function world(keys: Record<string, unknown> = { networkToken: "tok", networkAccount: { id: "a_ada", name: "ada" } }, driver = new FakeDriver()) {
  const egg = await newEgg();
  await egg.store.userEdit([{ path: "pages/p_board.json", content: JSON.stringify({ id: "p_board", title: "Board", kind: "page", data: {}, components: [{ id: "root", component: "Page", children: ["site"] }, { id: "site", component: "Embed", site: "p_board" }] }) }], "Seed board");
  const dir = join(egg.store.dir, "sites", "p_board");
  mkdirSync(join(dir, "assets"), { recursive: true });
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>Board</title>");
  writeFileSync(join(dir, "assets", "app.js"), "let a = 1;");
  writeFileSync(join(dir, "opal.site.json"), JSON.stringify({ title: "Team board", about: "Draw together", together: true }));
  writeFileSync(join(egg.dir, "files", "file_notes"), "# Plan\n\nShip **it**.\n\n- one\n- two");
  egg.db.run("INSERT INTO files (id, name, mime, size, at, source) VALUES ('file_notes', 'Launch plan.md', 'text/markdown', 30, ?, 'user')", new Date().toISOString());
  const sent: { method: string; path: string; body?: unknown; auth: string | null }[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const path = String(input).replace("https://net.test", "");
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body ? "(bytes)" : undefined;
    sent.push({ method: init?.method ?? "GET", path, body, auth: (init?.headers as Record<string, string>)?.authorization ?? null });
    const site = { id: SITE, revision: "a".repeat(32), owner: { id: "a_ada", name: "ada" }, title: body?.title ?? "Team board", about: "", kind: body?.kind ?? "site", visibility: body?.visibility ?? "private", together: !!body?.together, edit: "owner", editors: [], login: "none", source: body?.source ?? "page:p_board", version: 1, createdAt: "", updatedAt: "" };
    if (path === "/sites/mine") return Response.json({ sites: [site] });
    if (path === "/account/visit") return Response.json({ token: "visit-token" });
    return Response.json({ site, ok: true });
  }) as typeof fetch;
  const s = new Services(egg, { driver, settings: settings as never, keys: { cloudUrl: "https://net.test", cloudToken: "t", ...keys } as never, fetcher });
  s.network.verify = async () => {};
  return { egg, s, sent };
}

describe("what can be published", () => {
  it("is a website page and a text file, each with what its builder said about it", async () => {
    const { egg } = await world();
    const found = candidates(egg);
    expect(found.find((c) => c.source === "page:p_board")).toMatchObject({ title: "Team board", kind: "site", together: true, login: "none" });
    expect(found.find((c) => c.source === "file:file_notes")).toMatchObject({ title: "Launch plan", kind: "document", together: false });
  });

  it("gathers a site's own files, not its manifest, and a text file as one document", async () => {
    const { egg } = await world();
    expect(gather(egg, "page:p_board").files.map((f) => f.path).sort()).toEqual(["assets/app.js", "index.html"]);
    const doc = gather(egg, "file:file_notes");
    expect(doc.files.map((f) => f.path)).toEqual(["document.html"]);
    expect(doc.files[0]!.bytes().toString()).toContain("<article><h1>Plan</h1>");
    expect(() => gather(egg, "page:p_nope")).toThrow();
  });

  it("reads older site settings and prefers the Opal file when both exist", async () => {
    const { egg } = await world();
    const dir = join(egg.store.dir, "sites", "p_board");
    renameSync(join(dir, "opal.site.json"), join(dir, "egg.site.json"));
    expect(gather(egg, "page:p_board")).toMatchObject({ title: "Team board", together: true });
    writeFileSync(join(dir, "opal.site.json"), JSON.stringify({ title: "Menu" }));
    const menu = gather(egg, "page:p_board");
    expect(menu).toMatchObject({ title: "Menu", together: false });
    expect(menu.files.map(f => f.path).sort()).toEqual(["assets/app.js", "index.html"]);
  });

  it("turns Markdown into plain HTML and lets no tag through", () => {
    const html = markdownToHtml("# A <b>\n\nText with `code` and [a link](https://example.com).\n\n1. one\n2. two\n\n<script>alert(1)</script>");
    expect(html).toContain("<h1>A &lt;b&gt;</h1>");
    expect(html).toContain('<a href="https://example.com"');
    expect(html).toContain("<ol>\n<li>one</li>");
    expect(html).not.toContain("<script>");
  });
});

describe("publishing", () => {
  it("reports local creations even before the owner signs in or publishes anything", async () => {
    const egg = await newEgg(false);
    const s = new Services(egg, { driver: new FakeDriver(), settings: settings as never, keys: {} });
    expect(await shelf(s)).toMatchObject({ hasCreations: false, account: null, mine: [] });

    egg.db.run("INSERT INTO files (id, name, size, at) VALUES ('file_art', 'Drawing.png', 10, '')");
    expect((await shelf(s)).hasCreations).toBe(true);
    egg.db.run("DELETE FROM files WHERE id = 'file_art'");

    egg.db.run("INSERT INTO stage (id, kind, at, json) VALUES ('art', 'ink', '', '{}')");
    expect((await shelf(s)).hasCreations).toBe(true);
    egg.db.run("DELETE FROM stage WHERE id = 'art'");
    expect((await shelf(s)).hasCreations).toBe(false);

    await egg.store.userEdit([{ path: "pages/p_art.json", content: JSON.stringify({ id: "p_art", title: "Art", kind: "page", components: [{ id: "root", component: "Page", children: [] }] }) }]);
    expect((await shelf(s)).hasCreations).toBe(true);
  });

  it("sends the settings, every file, then what stays, as the signed-in owner", async () => {
    const { s, sent } = await world();
    const site = await publish(s, "page:p_board", { visibility: "public" });
    expect(site.url).toBe(`https://net.test/s/${SITE}`);
    expect(sent[0]).toMatchObject({ method: "POST", path: "/sites/candidates", auth: "Bearer tok", body: { source: "page:p_board", title: "Team board", about: "Draw together", visibility: "public", together: true } });
    expect(sent.filter((r) => r.method === "PUT").map((r) => r.path).sort()).toEqual([`/sites/${SITE}/files/assets/app.js?candidate=${"a".repeat(32)}`, `/sites/${SITE}/files/index.html?candidate=${"a".repeat(32)}`]);
    expect(sent.at(-1)).toMatchObject({ path: `/sites/${SITE}/commit`, body: { revision: "a".repeat(32) } });
  });

  it("publishes the new game from its build folder before the run merges its page", async () => {
    const driver = new FakeDriver([{
      files: {
        "pages/p_new_game.json": { id: "p_new_game", title: "Four-player tic-tac-toe", kind: "page", why: "Play tic-tac-toe with four people",
          components: [{ id: "root", component: "Page", children: ["game"] }, { id: "game", component: "Embed", site: "p_new_game" }] },
        "sites/p_new_game/index.html": "<title>Four-player tic-tac-toe</title>",
        "sites/p_new_game/opal.site.json": { together: true, topics: ["games"] },
      },
      calls: [{ tool: "publish", args: { page: "p_new_game", public: true, new: true } }],
      say: "Four-player tic-tac-toe is online.",
    }]);
    const { s, egg, sent } = await world(undefined, driver);
    let atVerification: ReturnType<typeof gameBuilds> = [];
    s.network.verify = async () => { atVerification = gameBuilds(s, "m.gboard", true); };
    const announced: string[] = [];
    s.egg.stream.subscribe(e => { if (e.type === "published" && e.gameTalk) announced.push(e.gameTalk); });
    expect(candidates(egg).some(c => c.source === "page:p_new_game")).toBe(false);
    const talk = s.makes.ask({ job: "gboard", text: "Make a game: Four-player tic-tac-toe" });
    await expect.poll(() => gameBuilds(s, talk, true)[0]?.status, { timeout: 12000 }).toBe("Published");
    expect(sent.find(r => r.path === "/sites/candidates")?.body).toMatchObject({ source: "page:p_new_game", visibility: "public", together: true, topics: ["games"] });
    expect(atVerification[0]).toMatchObject({ status: "Making", activity: "Checking the visitor page",
      previous: expect.arrayContaining(["Uploading files"]), elapsed: expect.stringMatching(/s$/) });
    expect(announced).toEqual([talk]);
    expect(gameBuilds(s, talk)[0]).toMatchObject({ site: SITE, lines: [{ who: "you" }, { who: "hatchling", text: "Four-player tic-tac-toe is online." }] });
  }, 15000);

  it("needs the owner signed in, and never sends the cloud token to the network's open routes", async () => {
    const { s, sent } = await world({});
    await expect(publish(s, "page:p_board")).rejects.toThrow("Sign in first");
    expect(sent).toEqual([]);
    expect((await shelf(s)).account).toBeNull();
  });

  it("shows what is online and what could be, and opens a thing with a visiting token only", async () => {
    const { s } = await world();
    const sh = await shelf(s);
    expect(sh.mine.map((m) => m.source)).toEqual(["page:p_board"]);
    expect(sh.candidates.map((c) => c.source)).toEqual(["file:file_notes"]);
    expect(await visitUrl(s, SITE)).toBe(`https://net.test/s/${SITE}#egg&t=visit-token`);
    // A game shared in the world opens at the table of that share, and at nothing that is not a table's name.
    expect(await visitUrl(s, SITE, "sh_abcdefghij")).toBe(`https://net.test/s/${SITE}#egg&t=visit-token&room=sh_abcdefghij`);
    expect(await visitUrl(s, SITE, "x&t=other")).toBe(`https://net.test/s/${SITE}#egg&t=visit-token`);
    await expect(visitUrl(s, "../x")).rejects.toThrow();
  });

  it("a hatchling publishes with the publish tool, and is told when nobody is signed in", async () => {
    const { s, egg } = await world();
    const h = Object.values(egg.definition.hatchlings)[0]!;
    const tool = eggTools(s, { id: "run_1", hatchling: h, tree: null }).find((t) => t.name === "publish")!;
    const events: { type: string }[] = [];
    egg.stream.subscribe((ev) => void events.push(ev));
    expect(await tool.handler({ page: "p_board" })).toContain(`privately at https://net.test/s/${SITE}`);
    // The owner is shown where it went: the page opens that thing's sharing, with the address and its code.
    expect(events.filter((e) => e.type === "published")).toMatchObject([{ source: "page:p_board", title: "Team board" }]);
    expect(await tool.handler({ page: "p_missing" })).toContain("Not published");
    expect(events.filter((e) => e.type === "published")).toHaveLength(1);
    const out = await world({});
    const t2 = eggTools(out.s, { id: "run_1", hatchling: h, tree: null }).find((t) => t.name === "publish")!;
    expect(await t2.handler({ page: "p_board" })).toContain("not signed in");
  });

  it("a new version of something online keeps its address: same source, or the same title", async () => {
    const { s, egg, sent } = await world();
    const h = Object.values(egg.definition.hatchlings)[0]!;
    const tool = eggTools(s, { id: "run_1", hatchling: h, tree: null }).find((t) => t.name === "publish")!;
    expect(await tool.handler({ file: "file_notes", title: "team board" })).toContain("Updated privately");
    expect(sent.find((x) => x.path === "/sites/candidates" && x.method === "POST")?.body).toMatchObject({ source: "file:file_notes", replaces: SITE });
    sent.length = 0;
    // Something else is online: a second address is not made unless the hatchling says it is a different thing.
    expect(await tool.handler({ file: "file_notes" })).toMatch(/^Not published\. Already online: abcdefghijklmnop "Team board"/);
    expect(sent.some((x) => x.path === "/sites/candidates" && x.method === "POST")).toBe(false);
    expect(await tool.handler({ file: "file_notes", replaces: "zzzzzzzzzzzzzzzz" })).toContain("Nothing of the owner's online");
    expect(await tool.handler({ file: "file_notes", replaces: SITE })).toContain("Updated");
    sent.length = 0;
    expect(await tool.handler({ file: "file_notes", new: true })).toContain("Published");
    expect((sent.find((x) => x.path === "/sites/candidates" && x.method === "POST")?.body as { replaces?: string }).replaces).toBeUndefined();
  });
});
