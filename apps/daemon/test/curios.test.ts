import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Services } from "../src/services.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { newsFromFeed } from "../src/personal/curio-sources.ts";
import { range } from "../src/personal/time.ts";
import { applyOps } from "../src/data/ops.ts";
import { newEgg } from "./fixture.ts";

const picture = "https://cdn.shopify.com/s/files/1/0475/3663/6059/files/book.webp";
const product = { available: true, handle: "print-book", title: "Print book", image: picture, price: "19.95" };
const story =
  '<item><title>New prints by Hokusai</title><link>https://www.theguardian.com/art/prints</link><media:content url="https://i.guim.co.uk/prints" width="640"/><pubDate>Thu, 03 Dec 2026 12:00:00 GMT</pubDate></item>';
const now = range("UTC", "2026-12-01", "2027-01-01");
it("keeps a pictured story with a matching person, its original and date", () => {
  expect(newsFromFeed(story, "Hokusai")[0]).toMatchObject({
    kind: "story",
    at: "2026-12-03T12:00:00.000Z",
    title: "New prints by Hokusai",
  });
  expect(newsFromFeed(story, "unrelated")).toEqual([]);
  expect(newsFromFeed(story.replace("New prints", "The party"), "art")).toEqual([]);
  expect(newsFromFeed(story.replace("media:content", "no-photo"), "Hokusai")).toEqual([]);
});
it("follows, caches real pictures, preserves bookmarks after unfollow and expires a stale price", async () => {
  const egg = await newEgg(false);
  let offline = false;
  const fetcher: typeof fetch = async (input) => {
    if (offline) throw Error("offline");
    const url = new URL(String(input));
    if (url.pathname === "/cart.js") return Response.json({ currency: "SGD" });
    if (url.pathname === "/search/suggest.json")
      return Response.json({ resources: { results: { products: [product, { ...product, image: "", handle: "no-visual" }] } } });
    if (url.pathname.endsWith("/rss")) return new Response("<rss>" + story + "</rss>");
    const bytes = readFileSync(new URL("../../../apps/web/public/curios/45434.webp", import.meta.url));
    return new Response(bytes, { headers: { "content-type": "image/webp" } });
  };
  const s = new Services(egg, { driver: new FakeDriver(), keys: {}, fetcher });
  try {
    const p = s.personal;
    p.curios.follow("Hokusai", true);
    await p.curios.refresh();
    const rows = p.summary(now).rows;
    expect(rows.map((r) => r.curio?.kind).sort()).toEqual(["art", "product", "story"]);
    const shop = rows.find((r) => r.curio?.kind === "product")!;
    expect(shop.curio).toMatchObject({
      publisher: "Art Institute of Chicago Shop",
      price: 19.95,
      currency: "SGD",
      image: expect.stringMatching(/^\/api\/personal\/curio-image\//),
    });
    p.act({ op: "save", key: shop.key, revision: shop.revision }, now);
    offline = true;
    egg.db.run("UPDATE curio_topics SET due=0");
    await p.curios.refresh();
    expect(p.summary(now).rows).toHaveLength(3);
    p.curios.follow("hokusai", false);
    const kept = p.summary(now);
    expect(kept.interests).toEqual([]);
    expect(kept.rows.map((r) => r.title)).toEqual(["Print book"]);
    expect(kept.savedCurios).toEqual([shop.curio!.url]);
    expect(kept.hasItems).toBe(true);
    expect(p.catalog.items()).toContainEqual({ kind: "curio", id: shop.source.id, title: shop.title, preview: shop.curio!.image });
    egg.db.run("UPDATE curio_kept SET checked=checked-90000000");
    const old = p.summary(now).rows[0];
    expect(old.curio?.price).toBeUndefined();
    p.act({ op: "unsave", key: old.key, revision: old.revision }, now);
    expect(p.summary(now).rows).toEqual([]);
  } finally {
    await s.stop();
    await egg.close();
  }
});

it("reads module finds from their mapped fields and retracts a saved find when its source becomes private", async () => {
  const egg = await newEgg(false);
  const s = new Services(egg, { driver: new FakeDriver(), keys: {}, fetcher: fetch });
  try {
    const fields = [
      { id: "f_title", type: "text" },
      { id: "f_owner", type: "person" },
      { id: "f_original", type: "url" },
      { id: "f_photo", type: "url" },
      { id: "f_amount", type: "money", currency: "EUR" },
    ].map((f) => ({ ...f, name: f.id }));
    const col = {
      id: "c_shop",
      name: "Studio ceramics",
      title: "f_title",
      fields,
      personal: {
        version: 1,
        mappings: [
          {
            kind: "curios",
            owner: { field: "f_owner", is: "owner" },
            when: [],
            curation: { kind: "product", image: "f_photo", url: "f_original", price: "f_amount" },
          },
        ],
      },
    };
    const change = () => egg.store.userEdit([{ path: "collections/c_shop.json", content: JSON.stringify(col) }], "Personal studio picks");
    await change();
    for (const [id, owner, image] of [
      ["r_plate", "owner", picture],
      ["r_private", "helper", picture],
      ["r_missing", "owner", ""],
    ])
      applyOps(egg.data, {
        actor: "user",
        ops: [
          {
            op: "record.create",
            id,
            collection: col.id,
            data: { f_title: "Blue plate", f_owner: owner, f_photo: image, f_original: "https://studio.example/plate", f_amount: 32 },
          },
        ],
      });
    const rows = s.personal.summary(now).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].curio).toMatchObject({ image: picture, price: 32, currency: "EUR", publisher: col.name });
    s.personal.act({ key: rows[0].key, op: "save", revision: rows[0].revision }, now);
    Object.assign(fields.find((f) => f.id === "f_photo")!, { hidden: true });
    await change();
    expect(s.personal.summary(now).rows).toEqual([]);
  } finally {
    await s.stop();
    await egg.close();
  }
});

it("keeps a rating and its remark across unfollow, rejects stale edits and removes feedback on request", async () => {
  const egg = await newEgg(false),
    s = new Services(egg, { driver: new FakeDriver(), keys: {}, fetcher: async () => new Response(null, { status: 503 }) });
  try {
    const p = s.personal;
    p.curios.follow("Hokusai", true);
    await p.curios.refresh();
    const row = p.summary(now).rows[0];
    const update = (rating: "like" | "dislike" | "note" | "clear", remark: string, feedbackRevision: string) =>
      p.act({ key: row.key, revision: row.revision, op: "rate", rating, remark, feedbackRevision }, now);
    update("like", "The indigo and the scale of the wave.", "");
    const first = p.summary(now).rows[0].feedback!;
    expect(first).toMatchObject({ rating: "like", remark: "The indigo and the scale of the wave." });
    expect(() => update("dislike", "Old edit", "")).toThrow(/Feedback changed/);
    update("dislike", "I already own this print.", first.revision);
    p.curios.follow("Hokusai", false);
    const kept = p.summary(now).rows[0].feedback!;
    expect(kept).toMatchObject({ rating: "dislike", remark: "I already own this print." });
    expect(() => update("note", "  ", kept.revision)).toThrow(/Write a note/);
    update("note", "Look at the paper texture.", kept.revision);
    const annotated = p.summary(now).rows[0].feedback!;
    expect(annotated).toMatchObject({ rating: "note", remark: "Look at the paper texture." });
    update("clear", "", annotated.revision);
    expect(p.summary(now).rows).toEqual([]);
  } finally {
    await s.stop();
    await egg.close();
  }
});
