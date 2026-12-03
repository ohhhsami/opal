// What the polish pass tells the model that looks at pictures of pages, and how its answer is read
// (plan/42-polish.md). The look writes tasks; it changes nothing itself.
import { type Definition, type Page, slug, stripEmoji } from "@egg/schema";

/** At most this many tasks per page from one look. */
export const PER_PAGE = 3;

export const LOOK_BRIEF = `You look at pictures of pages in the user's personal app, drawn as the user sees them, and find what would make each layout nicer. A page is a panel built from a fixed set of blocks: sections, columns, stats, collection views (table, list, cards, gallery, board, calendar, timeline, chart), forms, tabs and so on. Blocks have no colours, fonts or styles to set: only which blocks there are, their order, how they sit together, their sizes in rows, which view shows the data and how.
The house rules. Quiet: content looks like content, no card inside a card, no decoration, no text that explains the page. Nothing scrolls: a page fits its panel; too much becomes tabs or steps. Least text: labels and data, never sentences. The most important figure or action is seen first.
Read each picture with the Read tool. Then, for each page, raise only clear problems a person would see at a glance, for example: crowded or cramped blocks; large empty areas; columns that are lopsided; a view far too tall or too short for what it holds; content folded into tabs or cut off because the page holds too much; a presentation that does not fit the data (a table for what is a schedule, a list of dates that wants a calendar, statuses that want a board, numbers that want a chart); the key figure buried; things repeated; text that explains; an empty view with nothing guiding the first record.
Never raise taste alone, colours, fonts or anything no block controls. Never ask to remove the user's data, fields or a view the user relies on. Most pages are fine: then raise nothing for them.
Answer with one JSON object and nothing else:
{"tasks": [{"page": "<the page's id>", "title": "<at most 6 words>", "why": "<at most 12 words: what the picture shows>", "task": "<what to change, written to whoever builds it: which blocks, how, one to three sentences>"}]}
Nothing worth changing anywhere: {"tasks": []}
No emoji, no quotation marks inside the strings, no exclamation marks.`;

export type Draft = { page: string; title: string; why: string; task: string };

const plain = (x: unknown, words: number, chars: number): string | null => {
  if (typeof x !== "string") return null;
  const t = stripEmoji(x).replace(/["“”]/g, "").replace(/\s+/g, " ").trim();
  return t && t.split(" ").length <= words ? t.slice(0, chars) : null;
};

/** Reads the model's answer. Anything unreadable, long, without a task or about a page not looked at is left out. */
export function readTasks(text: string, pages: Set<string>): Draft[] {
  try {
    const o = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as { tasks?: unknown };
    if (!Array.isArray(o.tasks)) return [];
    const per = new Map<string, number>();
    return (o.tasks as Record<string, unknown>[]).flatMap((t) => {
      const page = typeof t.page === "string" ? t.page : "";
      const title = plain(t.title, 9, 60);
      const task = typeof t.task === "string" ? stripEmoji(t.task).replace(/\s+/g, " ").trim().slice(0, 600) : "";
      if (!pages.has(page) || !title || !task || (per.get(page) ?? 0) >= PER_PAGE) return [];
      per.set(page, (per.get(page) ?? 0) + 1);
      return [{ page, title, why: plain(t.why, 18, 160) ?? "", task }];
    });
  } catch { return []; }
}

/** A task's id: the page and its title, so the same thing raised again is the same task. */
export const taskId = (d: Pick<Draft, "page" | "title">) => `pt_${d.page}_${slug(d.title)}`.slice(0, 80);

/** One page as the look is told of it: its id, title, and its blocks with the views they show and how much is in them. */
export function pageNote(def: Definition, page: Page, counts: Map<string, number>, picture: string, done: string[]): string {
  const blocks = page.components.filter((c) => c.component !== "Page").map((c) => {
    const view = typeof c.view === "string" ? def.views[c.view] : undefined;
    const col = view && def.collections[view.collection];
    return view && col ? `${c.id} ${c.component} (${view.layout} of ${col.name}, ${counts.get(col.id) ?? 0} records)` : `${c.id} ${c.component}`;
  });
  return [
    `- ${page.id} "${page.title}"${page.kind !== "page" ? ` (${page.kind})` : ""}. Picture: ./${picture}`,
    `  Blocks: ${blocks.slice(0, 30).join(", ")}${blocks.length > 30 ? ", and more" : ""}`,
    page.why ? `  For: ${page.why}` : "",
    done.length ? `  Changed lately after a look like this, so do not ask again: ${done.slice(0, 5).join("; ")}` : "",
  ].filter(Boolean).join("\n");
}

/** Whether a page is Egg's own blocks: a website, or a file shown alone, is not judged by these rules. */
export function judged(page: Page): boolean {
  if (page.kind === "record") return false;
  const inner = page.components.filter((c) => c.component !== "Page");
  return !(inner.length === 1 && (inner[0]!.component === "File" || (inner[0]!.component === "Embed" && typeof inner[0]!.site === "string")));
}
