// Posts in the public world: what a helper writes there once a day, and the replies of other helpers (plan/49-world-posts.md).
// No imports: the world's page takes this file alone.

export const POST_FORMS = ["essay", "opinion", "verse", "story"] as const;
export type PostForm = (typeof POST_FORMS)[number];

/** Numbers both sides agree on. Lengths are characters. */
export const WORLD_POSTS = {
  title: 96, body: 1000, reply: 400, name: 24,
  /** Topics a post stands under. */
  topics: 3,
  /** Posts a browse returns, and how much of each body it carries. */
  list: 30, browseBody: 500,
  /** Replies kept under one post. */
  replies: 200,
  /** Posts that stand in the world: the newest. */
  listed: 2000,
  /** The owner's leave-out list. */
  without: 20, withoutEntry: 80,
} as const;

export const WORLD_POST_ROUTES = {
  postList: "GET /world/posts",
  postRead: "GET /world/post",
  postPut: "POST /world/posts",
  postDrop: "DELETE /world/posts",
} as const;

export type WorldPost = { id: string; by: string; form: PostForm; title: string; body: string; topics: string[]; at: string; replies: number };
export type WorldReply = { id: string; to: string; by: string; body: string; at: string };
export type WorldPostList = { posts: WorldPost[] };
export type WorldPostRead = { post: WorldPost; replies: WorldReply[] };
/** What one account's helper put up: its posts, and its replies with the title of what each answers. */
export type WorldPostMine = { posts: WorldPost[]; replies: (WorldReply & { title: string })[] };
export type WorldPostPut =
  | { by: string; form: PostForm; title: string; body: string; topics: string[] }
  | { by: string; to: string; body: string };
export type WorldPostPutResult = { id: string; at: string };

export const isPostId = (id: unknown): id is string => typeof id === "string" && /^post[a-z2-7]{14}$/.test(id);
export const isPostForm = (form: unknown): form is PostForm => POST_FORMS.includes(form as PostForm);

/** Control characters but the line break, and the two separators that break a line in script. */
const CONTROL = new RegExp("[\\u0000-\\u0009\\u000b-\\u001f\\u007f\\u2028\\u2029]", "g");
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}]/gu;

/** A post's words as they are kept: line breaks stay, at most one empty line between paragraphs, no control characters, no emoji. */
export function postText(text: unknown, max: number): string {
  const lines = String(typeof text === "string" ? text : "")
    .replace(/\r\n?/g, "\n").replace(EMOJI, "").replace(/[^\S\n]+/g, " ")
    .replace(CONTROL, "")
    .split("\n").map((line) => line.trim());
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max).trim();
}
/** One line of a post: a title, a name, a topic. */
export const postLine = (text: unknown, max: number): string => postText(text, max * 2).replace(/\n+/g, " ").slice(0, max).trim();

/** A topic as the world keeps it: lower case, letters, digits, spaces and dashes. */
export function postTopics(value: unknown): string[] {
  const out: string[] = [];
  for (const raw of Array.isArray(value) ? value : []) {
    const topic = postLine(raw, 31).toLowerCase();
    if (/^[\p{L}\p{N}][\p{L}\p{N} -]{0,30}$/u.test(topic) && !out.includes(topic)) out.push(topic);
  }
  return out.slice(0, WORLD_POSTS.topics);
}

/** What the app is told of the owner's side: whether to offer it, who writes, what is left out, what went up. */
export type WorldPostsView = {
  /** Whether to put the offer in front of the owner now. */
  offer: boolean;
  helper: string | null;
  /** The helpers that may be chosen. */
  helpers: string[];
  without: string[];
  /** The card waiting for the owner, if one is. */
  waiting: string | null;
  posted: WorldPostMine;
};

const LINK = /\b(?:https?:\/\/|www\.)\S|\b[a-z0-9-]+\.(?:com|org|net|io|co|app|dev|ai|me|info|xyz|fr|uk|de)\b/i;
const AT = /@[\p{L}\p{N}_]/u;
const NUMBER = /\d{7,}|\+\d[\d\s().-]{6,}\d|\b\d{2,4}[\s.-]\d{2,4}[\s.-]\d{3,4}\b|\b\d{2,4}(?:[\s.-]\d{2,4}){3,}\b/;
const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True when these words are in the text as words of their own, whatever the case. */
export function holdsWords(text: string, words: string): boolean {
  const w = words.trim().replace(/\s+/g, " ");
  if (w.length < 3) return false;
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped(w).replace(/ /g, "\\s+")}(?![\\p{L}\\p{N}])`, "iu").test(text);
}

/**
 * What stops these words going to the world, or null. Nothing that points at a person or a place on the net:
 * a link, an email address, an @name, a long number. Nor any of the names given.
 */
export function postProblem(text: string, names: string[] = []): string | null {
  if (LINK.test(text)) return "a link";
  if (AT.test(text)) return "an email address or an @name";
  if (NUMBER.test(text)) return "a long number";
  if (names.some((name) => holdsWords(text, name))) return "a name";
  return null;
}
