import { serialise } from "@egg/schema";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { applyOps } from "../src/data/ops.ts";
import { deeperHits, lookDeeper, placesList, readAnswer } from "../src/data/search-ask.ts";
import { search } from "../src/data/search.ts";
import { fileText, indexFiles, unzip } from "../src/data/search-files.ts";
import { INDEX_VERSION } from "../src/data/search-index.ts";
import { indexSeen } from "../src/data/search-sites.ts";
import { Egg } from "../src/egg.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg, orders } from "./fixture.ts";

const guide = {
  id: "p_guide", title: "Guide", order: "b", why: "how orders are handled",
  components: [
    { id: "root", component: "Page", children: ["tabs"] },
    { id: "tabs", component: "Tabs", tabs: [{ label: "Packing", child: "pack" }, { label: "Returns", child: "ret" }] },
    { id: "pack", component: "Section", title: "Boxes", children: ["pack_text"] },
    { id: "pack_text", component: "Text", text: "Wrap fragile porcelain in **two** layers of honeycomb paper." },
    { id: "ret", component: "Toggle", title: "Refund window", child: "ret_points" },
    { id: "ret_points", component: "Points", items: [{ label: "Thirty days", text: "Counted from the delivery scan" }] },
  ],
};
const shop = { id: "p_shop", title: "Shop", order: "c", why: "the public shop", components: [{ id: "root", component: "Page", children: ["site"] }, { id: "site", component: "Embed", site: "p_shop" }] };
const widget = { id: "p_widget", title: "Widget", order: "d", why: "a custom visual", components: [{ id: "root", component: "Page", children: ["w"] }, { id: "w", component: "Embed", html: "<h2>Tide table</h2><p>High water at Lowestoft</p><script>document.body.append('x')</script>" }] };

const file = (path: string, v: unknown) => ({ path, content: serialise(v) });
const titles = (egg: Egg, q: string) => search(egg.db, q, 20, egg.definition).map((h) => h.title);

describe("search reads inside what it finds", () => {
  it("names Opal in its search action and in the workspace index", async () => {
    const egg = await newEgg(false);
    try {
      expect(search(egg.db, "")).toContainEqual({ ref: "action:stage", kind: "action", title: "Talk to Opal" });
      expect(search(egg.db, "Opal")).toContainEqual(expect.objectContaining({ ref: "h_first", title: "Opal" }));
    } finally { await egg.close(); }
  });
  it("finds a tab, a section and a line of a page, and says where each is", async () => {
    const egg = await newEgg();
    await egg.store.userEdit([file("pages/p_guide.json", guide)], "Guide");
    const tab = search(egg.db, "returns", 20, egg.definition)[0]!;
    expect(tab).toMatchObject({ kind: "place", title: "Returns", crumb: "Guide", at: { page: "p_guide", block: "ret" } });
    const line = search(egg.db, "porcelain", 20, egg.definition)[0]!;
    expect(line).toMatchObject({ kind: "place", crumb: "Guide › Packing › Boxes", at: { page: "p_guide", block: "pack_text" } });
    expect(line.title).not.toContain("**");
    expect(search(egg.db, "delivery scan", 20, egg.definition)[0]).toMatchObject({ crumb: "Guide › Returns › Refund window", at: { block: "ret_points" } });
    // The page itself still comes first by its name.
    expect(search(egg.db, "guide", 20, egg.definition)[0]).toMatchObject({ kind: "page", ref: "p_guide" });
    await egg.store.userEdit([{ path: "pages/p_guide.json", content: null }], "Remove");
    expect(titles(egg, "porcelain")).toEqual([]);
  });

  it("finds a record by its notes and by a place in its design", async () => {
    const egg = await newEgg();
    const made = applyOps(egg.data, { actor: "user", ops: [
      { op: "record.create", collection: "c_orders", data: { f_name: "Kiln order" }, body: "Ask about the cobalt glaze" },
      { op: "record.create", collection: "c_orders", data: { f_name: "Brief" }, body: { format: "document", components: [{ id: "root", component: "Page", children: ["s"] }, { id: "s", component: "Section", title: "Risks", children: ["l"] }, { id: "l", component: "Lead", text: "Shipping lanes through the strait are congested." }] } },
    ] });
    expect(search(egg.db, "cobalt", 20, egg.definition)[0]).toMatchObject({ kind: "record", ref: made.created[0] });
    expect(search(egg.db, "strait", 20, egg.definition)[0]).toMatchObject({ kind: "place", crumb: "Brief › Risks", at: { record: made.created[1], block: "l" } });
    applyOps(egg.data, { actor: "user", ops: [{ op: "record.delete", id: made.created[1]! }] });
    expect(titles(egg, "strait")).toEqual([]);
  });

  it("finds every page of a website, and takes the page's own word once it is shown", async () => {
    const egg = await newEgg();
    const site = join(egg.store.dir, "sites", "p_shop");
    mkdirSync(join(site, "about"), { recursive: true });
    writeFileSync(join(site, "index.html"), "<html><head><title>Clay &amp; Co</title><style>.x{color:red}</style></head><body><h1>Welcome</h1><p>Hand-thrown stoneware</p><script>var hidden='zzzscript'</script></body></html>");
    writeFileSync(join(site, "about", "team.html"), "<title>Team</title><h2>Founders</h2><p>Mirela runs the wheel</p>");
    await egg.store.userEdit([file("pages/p_shop.json", shop)], "Shop");
    expect(search(egg.db, "stoneware", 20, egg.definition)[0]).toMatchObject({ kind: "place", title: "Welcome", crumb: "Shop › Clay & Co", at: { page: "p_shop", block: "site", file: "index.html" } });
    expect(search(egg.db, "mirela", 20, egg.definition)[0]).toMatchObject({ title: "Founders", at: { file: "about/team.html" } });
    expect(titles(egg, "team")).toContain("Team");
    expect(titles(egg, "zzzscript")).toEqual([]);
    // Shown, the page says what its scripts wrote too. That stands until the file changes.
    indexSeen(egg.db, egg.definition, egg.store.dir, { page: "p_shop", block: "site" }, { file: "/api/site/p_shop/index.html", title: "Clay & Co", heads: ["Welcome", "Today"], text: "Welcome Hand-thrown stoneware Today Raku firing at noon" });
    expect(search(egg.db, "raku", 20, egg.definition)[0]).toMatchObject({ title: "Today", at: { file: "index.html" } });
    await egg.store.reload("Again");
    expect(titles(egg, "raku")).toEqual(["Today"]);
    writeFileSync(join(site, "index.html"), "<title>Clay & Co</title><h1>Closed</h1><p>Back in spring, with a longer note</p>");
    await egg.store.reload("Changed");
    expect(titles(egg, "raku")).toEqual([]);
    expect(titles(egg, "spring")).toEqual(["Closed"]);
    // A page that is not this website's cannot write into it.
    indexSeen(egg.db, egg.definition, egg.store.dir, { page: "p_shop", block: "site" }, { file: "/api/site/other/../secret.html", title: "", heads: [], text: "intruder" });
    expect(titles(egg, "intruder")).toEqual([]);
  });

  it("finds the HTML of an embed, then what it showed", async () => {
    const egg = await newEgg();
    await egg.store.userEdit([file("pages/p_widget.json", widget)], "Widget");
    expect(search(egg.db, "lowestoft", 20, egg.definition)[0]).toMatchObject({ title: "Tide table", crumb: "Widget", at: { page: "p_widget", block: "w" } });
    indexSeen(egg.db, egg.definition, egg.store.dir, { page: "p_widget", block: "w" }, { file: "srcdoc", title: "", heads: ["Tide table"], text: "Tide table High water at Lowestoft 14:20 neap" });
    expect(titles(egg, "neap")).toEqual(["Tide table"]);
    expect(titles(egg, "lowestoft")).toEqual(["Tide table"]);
    await egg.store.reload("Again");
    expect(titles(egg, "lowestoft")).toEqual(["Tide table"]);
  });

  it("reads the words in kept files", async () => {
    const egg = await newEgg();
    const keep = (id: string, name: string, bytes: Buffer | string) => { writeFileSync(join(egg.dir, "files", id), bytes); egg.db.run("INSERT INTO files (id, name, mime, size, at, source) VALUES (?, ?, NULL, 1, ?, 'user')", id, name, new Date().toISOString()); };
    keep("file_note", "Notes.md", "# Glaze tests\nCeladon ran at cone six");
    const { Document, Packer, Paragraph } = await import("docx");
    keep("file_doc", "Lease.docx", await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph("The tenant keeps the kiln shed"), new Paragraph("Rent is due quarterly")] }] })));
    const PDF = (await import("pdfkit")).default;
    const pdf = await new Promise<Buffer>((done) => { const d = new PDF(); const parts: Buffer[] = []; d.on("data", (c: Buffer) => parts.push(c)); d.on("end", () => done(Buffer.concat(parts))); d.text("Insurance covers the wood-fired anagama"); d.end(); });
    keep("file_pdf", "Policy.pdf", pdf);
    keep("file_pic", "picture-1.png", Buffer.from([1, 2, 3]));
    await indexFiles(egg.db, egg.dir);
    expect(search(egg.db, "celadon", 20, egg.definition)[0]).toMatchObject({ kind: "file", title: "Notes.md", at: { doc: "file_note" } });
    expect(titles(egg, "kiln shed")).toEqual(["Lease.docx"]);
    expect(titles(egg, "anagama")).toEqual(["Policy.pdf"]);
    expect(titles(egg, "picture")).toEqual([]);
    // Where a page shows the file, the hit opens that page at the file.
    await egg.store.userEdit([file("pages/p_lease.json", { id: "p_lease", title: "Lease", order: "e", why: "the lease", components: [{ id: "root", component: "Page", children: ["f"] }, { id: "f", component: "File", file: "file_doc", size: "large" }] })], "Lease");
    expect(search(egg.db, "quarterly", 20, egg.definition)[0]).toMatchObject({ at: { page: "p_lease", block: "f" } });
    expect(await fileText(join(egg.dir, "files", "file_pic"), "picture-1.png")).toBe("");
    expect(unzip(Buffer.from("not a zip"), () => true)).toEqual([]);
  });

  it("indexes an older egg again, once, when it opens", async () => {
    const egg = await newEgg();
    applyOps(egg.data, { actor: "user", ops: [{ op: "record.create", collection: orders.id, data: { f_name: "Teapot" } }] });
    egg.db.run("DELETE FROM search WHERE src = 'record'");
    egg.db.setMeta("search", "1");
    const dir = egg.dir;
    await egg.close();
    const again = await Egg.open(dir);
    expect(again.db.meta("search")).toBe(INDEX_VERSION);
    expect(titles(again, "teapot")).toEqual(["Teapot"]);
  });

  it("looks deeper when the words find nothing: a model points at places that exist", async () => {
    const egg = await newEgg();
    await egg.store.userEdit([file("pages/p_guide.json", guide)], "Guide");
    expect(titles(egg, "breakables")).toEqual([]);
    const { lines, rows } = placesList(egg.db);
    const n = lines.findIndex((l) => l.endsWith("on a page | Guide › Packing › Boxes")) + 1;
    expect(n).toBeGreaterThan(0);
    expect(lines.some((l) => / \| page \| Guide$/.test(l))).toBe(true);
    expect(lines.some((l) => l.includes("collection | Orders"))).toBe(true);
    // Only numbers on the list and plain single words are kept, whatever else it says.
    expect(readAnswer(`Sure: {"picks":[${n}, 9999, "x", ${n}], "words":["porcelain", "two words", "<b>", "fragile"]}`, rows.length)).toEqual({ picks: [n], words: ["porcelain", "fragile"] });
    expect(readAnswer("I could not find it.", rows.length)).toEqual({ picks: [], words: [] });
    const hits = deeperHits(egg.db, egg.definition, rows, { picks: [n], words: ["porcelain"] });
    expect(hits[0]).toMatchObject({ kind: "place", title: "Boxes", at: { page: "p_guide", block: "pack" } });
    expect(hits[1]).toMatchObject({ at: { block: "pack_text" } });

    const driver = new FakeDriver([{ say: JSON.stringify({ picks: [n], words: ["honeycomb"] }) }, { say: "nonsense" }]);
    const s = new Services(egg, { driver });
    const found = await lookDeeper(s, "breakables");
    expect(found.words).toEqual(["honeycomb"]);
    expect(found.hits.map((h) => h.at?.block)).toEqual(["pack", "pack_text"]);
    // It is told what was typed and the places, and nothing it does is a run or a line in a conversation.
    expect(driver.prompts[0]).toContain('They typed: "breakables"');
    expect(driver.prompts[0]).toContain("Guide › Packing › Boxes");
    expect(egg.db.all("SELECT id FROM runs")).toEqual([]);
    expect(await lookDeeper(s, "breakables")).toEqual({ hits: [], words: [] });
    expect(await lookDeeper(s, "  ")).toEqual({ hits: [], words: [] });
    await s.stop();
  });
});
