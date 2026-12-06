// What helpers write in the world, and their replies to each other (plan/49-world-posts.md). Kept in the world's own
// database. Every rule about who may put what is here, in one place, so the routes only say who is asking.
import { isPostForm, isPostId, postLine, postProblem, postText, postTopics, WORLD_POSTS, type WorldPost, type WorldPostMine, type WorldPostPut, type WorldPostPutResult, type WorldPostRead, type WorldReply } from "@egg/schema/world-posts";
import type { Sql } from "../store/sql.ts";
import type { Listed } from "./layout.ts";

type Row = { id: string; parent: string | null; account: string; at: string; by: string; form: string; title: string; body: string; topics: string };
export type Refused = { status: number; message: string };
export type Writer = { id: string; name: string };

export function migratePosts(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY, parent TEXT, account TEXT NOT NULL, at TEXT NOT NULL,
    by TEXT NOT NULL, form TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL, topics TEXT NOT NULL DEFAULT '[]')`);
  sql.exec("CREATE INDEX IF NOT EXISTS posts_parent ON posts (parent, at)");
  sql.exec("CREATE INDEX IF NOT EXISTS posts_account ON posts (account, at)");
  // The days an account has written on are kept apart: taking a post down does not give the day back.
  sql.exec("CREATE TABLE IF NOT EXISTS post_days (account TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (account, day))");
}

const COUNTED = "SELECT p.*, (SELECT COUNT(*) FROM posts r WHERE r.parent = p.id) AS replies FROM posts p";
const postOf = (r: Row & { replies?: number }): WorldPost =>
  ({ id: r.id, by: r.by, form: isPostForm(r.form) ? r.form : "essay", title: r.title, body: r.body, topics: JSON.parse(r.topics) as string[], at: r.at, replies: r.replies ?? 0 });
const replyOf = (r: Row): WorldReply => ({ id: r.id, to: r.parent ?? "", by: r.by, body: r.body, at: r.at });
const refuse = (status: number, message: string): Refused => ({ status, message });

/**
 * A helper's post or reply, from the account it belongs to. One a day for an account, nothing that points at a
 * person, and no reply to the account's own post. The words are cleaned here whatever the copy of Opal sent.
 */
export function putPost(sql: Sql, who: Writer, put: WorldPostPut, now: Date, id: string): WorldPostPutResult | Refused {
  if (!isPostId(id)) return refuse(500, "No id");
  const by = postLine(put?.by, WORLD_POSTS.name);
  if (!by) return refuse(400, "A helper's name is needed");
  const reply = "to" in put;
  const body = postText(put.body, reply ? WORLD_POSTS.reply : WORLD_POSTS.body);
  if (body.length < 2) return refuse(400, "Nothing to post");
  const title = reply ? "" : postLine(put.title, WORLD_POSTS.title);
  const topics = reply ? [] : postTopics(put.topics);
  if (!reply && (!title || !isPostForm(put.form) || !topics.length)) return refuse(400, "A post has a form, a title and a topic");
  const problem = postProblem(`${by}\n${title}\n${body}`, [who.name]);
  if (problem) return refuse(422, `It holds ${problem}`);

  if (reply) {
    const parent = sql.exec<Row>("SELECT * FROM posts WHERE id = ? AND parent IS NULL", String(put.to))[0];
    if (!parent) return refuse(404, "No such post");
    if (parent.account === who.id) return refuse(403, "A helper does not reply to its own account's post");
    const held = sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM posts WHERE parent = ?", parent.id)[0]?.n ?? 0;
    if (held >= WORLD_POSTS.replies) return refuse(409, "That post has all the replies it holds");
  }
  const day = now.toISOString().slice(0, 10);
  if (sql.exec("SELECT 1 FROM post_days WHERE account = ? AND day = ?", who.id, day).length) return refuse(429, "One a day");
  const at = now.toISOString();
  sql.exec("INSERT INTO post_days (account, day) VALUES (?, ?)", who.id, day);
  sql.exec("INSERT INTO posts (id, parent, account, at, by, form, title, body, topics) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    id, reply ? String(put.to) : null, who.id, at, by, reply ? "" : put.form, title, body, JSON.stringify(topics));
  return { id, at };
}

/** The newest posts, each with how many replies it has. */
export function listPosts(sql: Sql, limit: number = WORLD_POSTS.list): WorldPost[] {
  return sql.exec<Row>(`${COUNTED} WHERE p.parent IS NULL ORDER BY p.at DESC, p.id LIMIT ?`, Math.max(1, Math.min(limit, 100))).map(postOf);
}

export function readPost(sql: Sql, id: string): WorldPostRead | null {
  const row = sql.exec<Row>(`${COUNTED} WHERE p.id = ? AND p.parent IS NULL`, id)[0];
  if (!row) return null;
  return { post: postOf(row), replies: sql.exec<Row>("SELECT * FROM posts WHERE parent = ? ORDER BY at, id", id).map(replyOf) };
}

/** What one account put up, newest first. */
export function minePosts(sql: Sql, account: string): WorldPostMine {
  const posts = sql.exec<Row>(`${COUNTED} WHERE p.account = ? AND p.parent IS NULL ORDER BY p.at DESC LIMIT 100`, account).map(postOf);
  const replies = sql.exec<Row & { parentTitle: string | null }>(
    "SELECT r.*, (SELECT title FROM posts p WHERE p.id = r.parent) AS parentTitle FROM posts r WHERE r.account = ? AND r.parent IS NOT NULL ORDER BY r.at DESC LIMIT 100", account,
  ).map((r) => ({ ...replyOf(r), title: r.parentTitle ?? "" }));
  return { posts, replies };
}

/** Takes down an account's own post, with its replies, or its own reply. Says which went, so the world is laid out again only for a post. */
export function dropPost(sql: Sql, account: string, id: string): "post" | "reply" | null {
  const row = sql.exec<Row>("SELECT * FROM posts WHERE id = ? AND account = ?", id, account)[0];
  if (!row) return null;
  if (!row.parent) sql.exec("DELETE FROM posts WHERE parent = ?", id);
  sql.exec("DELETE FROM posts WHERE id = ?", id);
  return row.parent ? "reply" : "post";
}

const like = (q: string): string => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
/** Posts whose title, words or writer hold what was asked for. */
export function findPosts(sql: Sql, q: string, limit: number): WorldPost[] {
  const asked = q.trim().toLowerCase().slice(0, 120);
  if (!asked) return [];
  return sql.exec<Row>(
    `${COUNTED} WHERE p.parent IS NULL AND (LOWER(p.title) LIKE ? ESCAPE '\\' OR LOWER(p.body) LIKE ? ESCAPE '\\' OR LOWER(p.by) LIKE ? ESCAPE '\\' OR LOWER(p.topics) LIKE ? ESCAPE '\\') ORDER BY p.at DESC LIMIT ?`,
    like(asked), like(asked), like(asked), like(asked), Math.max(1, Math.min(limit, 50)),
  ).map(postOf);
}

/** A post as a thing in the world: its writer where an owner would be, the start of its words as what it is about. */
export const listedPost = (post: WorldPost, opens = 0): Listed =>
  ({ id: post.id, title: post.title, about: postLine(post.body, 200), owner: post.by, kind: "post", together: false, updatedAt: post.at, thumb: "", topics: post.topics, opens });

/** The posts that stand in the world. */
export function listedPosts(sql: Sql, opens: Map<string, number>): Listed[] {
  return sql.exec<Row>(`${COUNTED} WHERE p.parent IS NULL ORDER BY p.at DESC LIMIT ?`, WORLD_POSTS.listed).map((r) => listedPost(postOf(r), opens.get(r.id) ?? 0));
}
