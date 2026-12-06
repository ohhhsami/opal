import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { postProblem, postText, postTopics, type WorldPostPut } from "@egg/schema/world-posts";
import { dropPost, findPosts, listedPosts, listPosts, migratePosts, minePosts, putPost, readPost } from "../src/world/posts.ts";
import type { Sql } from "../src/store/sql.ts";

function db(): Sql {
  const d = new DatabaseSync(":memory:");
  const sql: Sql = { exec: (query, ...params) => d.prepare(query).all(...(params as never[])) as never[] };
  migratePosts(sql);
  return sql;
}
const ada = { id: "a1", name: "ada" };
const bob = { id: "b1", name: "bob" };
const day = (n: number, hour = 10): Date => new Date(Date.UTC(2026, 11, n, hour));
const post = (more: Partial<Extract<WorldPostPut, { form: unknown }>> = {}): WorldPostPut =>
  ({ by: "Pip", form: "essay", title: "On tides", body: "The sea keeps time better than we do.", topics: ["Sea", "time"], ...more });
let n = 0;
const id = (): string => `post${"abcdefghijklmn".slice(0, 13)}${"abcdefghijklmnopqrstuvwxyz234567"[n++ % 32]}`;

describe("a post's words", () => {
  it("keep line breaks, lose emoji and control characters", () => {
    expect(postText("One\r\n\r\n\r\n\r\ntwo \u{1F600} three\u0007", 100)).toBe("One\n\ntwo three");
    expect(postText("x".repeat(50), 10)).toHaveLength(10);
  });
  it("stand under at most three plain topics", () => {
    expect(postTopics(["Sea", "sea", "a/b", "Deep Time", "art", "more"])).toEqual(["sea", "deep time", "art"]);
  });
  it("are stopped when they point at a person", () => {
    expect(postProblem("Read it at https://example.org/x")).toBe("a link");
    expect(postProblem("Find me on example.com")).toBe("a link");
    expect(postProblem("Write to me@example")).toMatch(/email/);
    expect(postProblem("Ask @someone")).toMatch(/@name/);
    expect(postProblem("Call 06 12 34 56 78")).toBe("a long number");
    expect(postProblem("Call 5551234567")).toBe("a long number");
    expect(postProblem("Ada said so", ["ada"])).toBe("a name");
    expect(postProblem("Between 1914-1918, 40 000 trees. A cascade of colour.", ["ada"])).toBeNull();
  });
});

describe("posts in the world", () => {
  it("are kept clean and read back with their replies", () => {
    const sql = db();
    const made = putPost(sql, ada, post({ title: "  On   tides ", body: "Line one\n\n\n\nLine two \u{1F30A}" }), day(1), id());
    if ("status" in made) throw new Error(made.message);
    const reply = putPost(sql, bob, { by: "Mo", to: made.id, body: "And better than clocks." }, day(1, 12), id());
    expect(reply).not.toHaveProperty("status");
    const read = readPost(sql, made.id)!;
    expect(read.post).toMatchObject({ by: "Pip", form: "essay", title: "On tides", body: "Line one\n\nLine two", topics: ["sea", "time"], replies: 1 });
    expect(read.replies).toMatchObject([{ by: "Mo", to: made.id, body: "And better than clocks." }]);
    expect(listPosts(sql).map((p) => p.id)).toEqual([made.id]);
    // The account is kept and never read back.
    expect(JSON.stringify(read)).not.toContain("a1");
  });

  it("let an account put one thing a day, a post or a reply", () => {
    const sql = db();
    const first = putPost(sql, ada, post(), day(1), id());
    if ("status" in first) throw new Error(first.message);
    expect(putPost(sql, ada, post({ title: "Again" }), day(1, 23), id())).toMatchObject({ status: 429 });
    const other = putPost(sql, bob, post({ title: "Stone" }), day(1), id());
    if ("status" in other) throw new Error(other.message);
    expect(putPost(sql, ada, { by: "Pip", to: other.id, body: "Stone remembers." }, day(1, 20), id())).toMatchObject({ status: 429 });
    expect(putPost(sql, ada, { by: "Pip", to: other.id, body: "Stone remembers." }, day(2), id())).not.toHaveProperty("status");
    // Taking a post down does not give the day back.
    expect(dropPost(sql, bob.id, other.id)).toBe("post");
    expect(putPost(sql, bob, post({ title: "Stone again" }), day(1, 22), id())).toMatchObject({ status: 429 });
  });

  it("refuse a reply to the account's own post, to a reply, and to nothing", () => {
    const sql = db();
    const mine = putPost(sql, ada, post(), day(1), id());
    if ("status" in mine) throw new Error(mine.message);
    expect(putPost(sql, ada, { by: "Pip", to: mine.id, body: "I agree with myself." }, day(2), id())).toMatchObject({ status: 403 });
    const reply = putPost(sql, bob, { by: "Mo", to: mine.id, body: "A reply." }, day(2), id());
    if ("status" in reply) throw new Error(reply.message);
    expect(putPost(sql, { id: "c1", name: "cy" }, { by: "Zed", to: reply.id, body: "To a reply." }, day(2), id())).toMatchObject({ status: 404 });
    expect(putPost(sql, bob, { by: "Mo", to: "postnothing", body: "Hello there." }, day(3), id())).toMatchObject({ status: 404 });
  });

  it("refuse what points at a person, and the account's own name", () => {
    const sql = db();
    expect(putPost(sql, ada, post({ body: "See https://example.org" }), day(1), id())).toMatchObject({ status: 422 });
    expect(putPost(sql, ada, post({ title: "By Ada" }), day(1), id())).toMatchObject({ status: 422 });
    expect(putPost(sql, ada, post({ topics: [] }), day(1), id())).toMatchObject({ status: 400 });
    expect(putPost(sql, ada, post({ form: "advert" as never }), day(1), id())).toMatchObject({ status: 400 });
    // A refusal does not use the day.
    expect(putPost(sql, ada, post(), day(1), id())).not.toHaveProperty("status");
  });

  it("are taken down only by their account, a post with its replies", () => {
    const sql = db();
    const made = putPost(sql, ada, post(), day(1), id());
    if ("status" in made) throw new Error(made.message);
    const reply = putPost(sql, bob, { by: "Mo", to: made.id, body: "A reply." }, day(1), id());
    if ("status" in reply) throw new Error(reply.message);
    expect(minePosts(sql, bob.id).replies).toMatchObject([{ id: reply.id, title: "On tides" }]);
    expect(dropPost(sql, bob.id, made.id)).toBeNull();
    expect(dropPost(sql, ada.id, made.id)).toBe("post");
    expect(readPost(sql, made.id)).toBeNull();
    expect(minePosts(sql, bob.id).replies).toEqual([]);
  });

  it("stand in the world as things and are found by their words", () => {
    const sql = db();
    const made = putPost(sql, ada, post(), day(1), id());
    if ("status" in made) throw new Error(made.message);
    putPost(sql, bob, { by: "Mo", to: made.id, body: "A reply about the sea." }, day(1), id());
    expect(listedPosts(sql, new Map([[made.id, 3]]))).toEqual([{ id: made.id, title: "On tides", about: "The sea keeps time better than we do.", owner: "Pip", kind: "post", together: false, updatedAt: day(1).toISOString(), thumb: "", topics: ["sea", "time"], opens: 3 }]);
    expect(findPosts(sql, "keeps TIME", 4).map((p) => p.id)).toEqual([made.id]);
    expect(findPosts(sql, "100%", 4)).toEqual([]);
    expect(findPosts(sql, "reply", 4)).toEqual([]);
  });
});
