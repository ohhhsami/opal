// One way to ask for a picture, shared by the hatchling's `picture` tool and the drawer's (plan/31-pictures.md).
import type { Egg } from "../egg.ts";
import type { Keys } from "../config.ts";
import { type Found, searchPictures, type Want } from "./picture-search.ts";
import { type PictureShape, type PictureStyle, pictureFromWeb, pictureMade } from "./pictures.ts";

export type PictureAsk = {
  /** Words for a real thing: a place, a product, an artwork, a brand's logo. */
  search?: string;
  /** With search: keep the best match at once instead of listing them. */
  keep?: boolean;
  /** A picture's address, or a page's, whose own picture (or logo) is taken. */
  url?: string;
  /** What to make, for what does not exist yet. */
  prompt?: string;
  style?: PictureStyle;
  shape?: PictureShape;
  /** Earlier picture ids to follow: a story's characters, a brand's mark. */
  like?: string[];
  want?: Want;
};

export type PictureAnswer = { id: string; source: string; credit?: string } | { found: Found[] };

type Needs = { egg: Egg; keys: Keys; fetcher: typeof fetch };

const sourceOf = (egg: Egg, id: string) => egg.db.get<{ source: string }>("SELECT source FROM files WHERE id = ?", id)?.source ?? "";

export async function askPicture({ egg, keys, fetcher }: Needs, a: PictureAsk): Promise<PictureAnswer> {
  const want: Want = a.want ?? (a.style === "logo" ? "logo" : "any");
  if (a.url) {
    const id = await pictureFromWeb(egg, a.url, true, fetcher, want);
    return { id, source: sourceOf(egg, id) };
  }
  if (a.search?.trim()) {
    const found = await searchPictures(a.search, want, fetcher);
    if (!found.length) throw new Error(`Nothing found for "${a.search.trim()}"`);
    if (!a.keep) return { found };
    let last = "";
    // The best match that can be kept: one that will not download is passed over for the next.
    for (const f of found.slice(0, 4)) {
      try {
        const id = await pictureFromWeb(egg, f.url, true, fetcher);
        egg.db.run("UPDATE files SET source = ? WHERE id = ?", `${f.page}${f.credit ? ` (${f.credit})` : ""}`.slice(0, 500), id);
        return { id, source: f.page, ...(f.credit ? { credit: f.credit } : {}) };
      } catch (e) { last = (e as Error).message; }
    }
    throw new Error(last || "None of them could be kept");
  }
  if (a.prompt?.trim()) {
    const id = await pictureMade(egg, a.prompt, a.style ?? "illustration", keys.openai, fetcher, { shape: a.shape, like: a.like });
    return { id, source: sourceOf(egg, id) };
  }
  throw new Error("Give search, url or prompt");
}

/** The answer as the hatchling reads it. */
export function pictureText(r: PictureAnswer): string {
  if ("found" in r) {
    return `Found ${r.found.length}. Keep one with {"url": its address}, and put its page under sources:\n` + r.found.map((f, i) =>
      `${i + 1}. ${f.title}${f.width ? ` (${f.width}x${f.height}${f.svg ? ", SVG" : ""})` : f.svg ? " (SVG)" : ""}${f.credit ? `, ${f.credit}` : ""}\n   ${f.url}\n   page ${f.page}`).join("\n");
  }
  return `Kept: ${r.id}${r.credit ? `. Credit: ${r.credit}` : ""}${/^https:/.test(r.source) ? `. Source: ${r.source.split(" ")[0]}` : ""}`;
}
