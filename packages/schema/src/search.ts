import type { ItemRef } from "./personal.ts";
// What search returns, and how the text of an HTML page is read without a browser. Shared by the daemon, which
// keeps the index, and the page, which opens a hit at the place it names (plan/02-data-model.md).

/** Where a hit is, inside the thing it opens: a block of a page or of a record's design, a file of a website. */
export type HitPlace = { item?: ItemRef; page?: string; record?: string; block?: string; /** A page of a website: its path in the site's folder. */ file?: string; /** A kept file, when no page or record shows it. */ doc?: string };

export type SearchKind = "record" | "page" | "hatchling" | "action" | "collection" | "place" | "file";
export type SearchHit = { ref: string; kind: SearchKind; collection?: string; title: string; snippet?: string; /** The way to it, shortest first: Health › Plans. */ crumb?: string; at?: HitPlace };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©" };
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m;
  const code = e[1]?.toLowerCase() === "x" ? Number.parseInt(e.slice(2), 16) : Number.parseInt(e.slice(1), 10);
  return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
});
const tidy = (s: string) => decode(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

export type HtmlText = { title: string; /** The page cut at its headings. The first part may have no heading. */ sections: { head: string; text: string }[]; /** True when the page has scripts that may write more than is in the file. */ scripted: boolean };

/**
 * The words of an HTML page as written in its file: its title, then its text cut at each h1 to h4. What a script
 * writes later is not here; the page reports that itself once it is shown, through the bridge.
 */
export function htmlText(html: string): HtmlText {
  const scripted = /<script[\s>]/i.test(html);
  const title = tidy(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
  const body = (/<body[^>]*>([\s\S]*)/i.exec(html)?.[1] ?? html)
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|template|noscript|svg|head)[\s>][\s\S]*?<\/\1\s*>/gi, " ")
    // What a picture or a control says counts as text.
    .replace(/<[^>]*\s(?:alt|aria-label|placeholder)\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi, (m, a?: string, b?: string) => `${m} ${a ?? b ?? ""} `);
  const sections: HtmlText["sections"] = [];
  const cut = /<h([1-4])[^>]*>([\s\S]*?)<\/h\1\s*>/gi;
  let from = 0;
  let head = "";
  for (let m = cut.exec(body); m; m = cut.exec(body)) {
    const text = tidy(body.slice(from, m.index));
    if (head || text) sections.push({ head, text });
    head = tidy(m[2] ?? "");
    from = m.index + m[0].length;
  }
  const rest = tidy(body.slice(from));
  if (head || rest) sections.push({ head, text: rest });
  return { title, sections, scripted };
}

/** What a shown page says of itself: its file, its title, its headings and all the text on it. */
export type SeenPage = { file: string; title: string; heads: string[]; text: string };

/** A rendered page's text cut at its headings, in the order they appear in the text. */
export function seenSections(seen: SeenPage): HtmlText["sections"] {
  const text = seen.text.replace(/\s+/g, " ").trim();
  const sections: HtmlText["sections"] = [];
  let from = 0;
  let head = "";
  for (const raw of seen.heads) {
    const h = raw.replace(/\s+/g, " ").trim();
    const i = h ? text.indexOf(h, from) : -1;
    if (i < 0) continue;
    const before = text.slice(from, i).trim();
    if (head || before) sections.push({ head, text: before });
    head = h;
    from = i + h.length;
  }
  const rest = text.slice(from).trim();
  if (head || rest) sections.push({ head, text: rest });
  return sections;
}
