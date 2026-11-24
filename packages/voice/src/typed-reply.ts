// A typed thinker reply into bubbles for the short part and cards for the rest.
import { MAX_WORDS, firstSentence, toBubbles } from "./bubbles.ts";
import type { CardDraft } from "./to-card.ts";

export type ReplyPart = { type: "bubble"; text: string } | { type: "card"; card: CardDraft };
export type TypedReply = { parts: ReplyPart[]; bubbles: string[]; cards: CardDraft[] };

const NOTE_MAX = 1200;
const FENCE = /^\s*(`{3,}|~{3,})\s*([\w-]*)\s*(.*)$/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
const LIST = /^\s*([-*+]|\d+[.)])\s+/;

/** Markdown to plain words. Addresses are dropped: they are never spoken. */
export function plainText(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/(\*\*|__|\*|_|`|~~)/g, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function cells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return inner.split(/(?<!\\)\|/).map((c) => plainText(c.replace(/\\\|/g, "|")));
}

const value = (cell: string): string | number | null => (cell === "" ? null : /^-?\d+(\.\d+)?$/.test(cell) ? Number(cell) : cell);

/** A Markdown table's lines into columns and rows, within the card limits. */
function table(lines: string[]): { columns: string[]; rows: (string | number | null)[][] } {
  const columns = cells(lines[0]!).slice(0, 8).map((c) => clip(c, 40));
  const rows = lines.slice(2, 42).map((line) => {
    const row = cells(line).slice(0, columns.length).map(value);
    return [...row, ...Array<null>(columns.length - row.length).fill(null)];
  });
  return { columns, rows };
}

const isTableAt = (lines: string[], i: number): boolean => {
  const rule = lines[i + 1] ?? "";
  return !!lines[i]?.includes("|") && TABLE_RULE.test(rule) && rule.includes("-") && rule.includes("|");
};

function code(lang: string, body: string, title?: string): CardDraft {
  const open = `\`\`\`${lang}\n`;
  const text = `${open}${clip(body, NOTE_MAX - open.length - 4)}\n\`\`\``;
  return { kind: "note", content: { ...(title ? { title } : {}), text } };
}

function block(lang: string, info: string, body: string, title?: string): CardDraft {
  const named = title ? { title } : {};
  if (lang === "mermaid" && body.length <= 4000) return { kind: "diagram", content: { ...named, mermaid: body } };
  if (lang === "html" && body.length <= 20000) return { kind: "embed", content: { ...named, html: body } };
  if (lang === "chart") {
    const lines = body.split("\n");
    const start = lines.findIndex((_, i) => isTableAt(lines, i));
    if (start >= 0) {
      const kind = (["bar", "line", "pie"] as const).find((k) => info.split(/\s+/).includes(k)) ?? "bar";
      const heading = plainText(lines.slice(0, start).join(" "));
      const chartTitle = heading ? { title: clip(heading, 60) } : named;
      return { kind: "chart", content: { ...chartTitle, chart: kind, ...table(lines.slice(start).filter((l) => l.includes("|"))) } };
    }
  }
  return code(lang, body, title);
}

/** Long prose into note cards, broken at paragraph ends. */
function notes(text: string, title?: string): CardDraft[] {
  const out: string[] = [];
  for (const para of text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)) {
    const last = out.at(-1);
    if (last !== undefined && last.length + para.length + 2 <= NOTE_MAX) out[out.length - 1] = `${last}\n\n${para}`;
    else for (let rest = para; rest; rest = rest.slice(NOTE_MAX)) out.push(rest.slice(0, NOTE_MAX));
  }
  return out.map((t, i) => ({ kind: "note", content: { ...(title && i === 0 ? { title } : {}), text: t } }));
}

/** Prose: up to `maxBubbles` short bubbles, or one lead sentence and the rest on a note. */
function prose(text: string, title: string | undefined, maxBubbles: number): ReplyPart[] {
  const listed = text.split("\n").some((line) => LIST.test(line));
  const all = toBubbles(plainText(text));
  if (!listed && all.length <= maxBubbles) return all.map((t) => ({ type: "bubble", text: t }));
  const [first = "", ...later] = text.split(/\n\s*\n/);
  const [head, tail] = listed ? ["", first] : firstSentence(first);
  const rest = [tail, ...later].filter((p) => p.trim()).join("\n\n");
  const lead = toBubbles(plainText(head));
  const short = lead.length === 1 && lead[0]!.split(/\s+/).length <= MAX_WORDS;
  const body = short ? rest : text;
  return [
    ...(short ? [{ type: "bubble" as const, text: lead[0]! }] : []),
    ...notes(body, title).map((card) => ({ type: "card" as const, card })),
  ];
}

/** Parse a typed reply. Rich forms: a Markdown table, a `chart` block holding a table, `mermaid`, `html`. Other blocks stay as code. */
export function parseTypedReply(text: string, options: { maxBubbles?: number } = {}): TypedReply {
  const maxBubbles = options.maxBubbles ?? 2;
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const parts: ReplyPart[] = [];
  let buffer: string[] = [];
  let title: string | undefined;
  const takeTitle = (): string | undefined => {
    const t = title;
    title = undefined;
    return t;
  };
  const flush = () => {
    const body = buffer.join("\n").trim();
    buffer = [];
    if (!body) return;
    const made = prose(body, title, maxBubbles);
    if (made.some((p) => p.type === "card")) title = undefined;
    parts.push(...made);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fence = FENCE.exec(line);
    if (fence) {
      flush();
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i]!.trim().startsWith(fence[1]!); i++) body.push(lines[i]!);
      parts.push({ type: "card", card: block(fence[2]!.toLowerCase(), fence[3]!.toLowerCase(), body.join("\n").trim(), takeTitle()) });
    } else if (isTableAt(lines, i)) {
      flush();
      const rowsAt = i;
      while (i + 1 < lines.length && lines[i + 1]!.includes("|")) i++;
      const named = takeTitle();
      parts.push({ type: "card", card: { kind: "table", content: { ...(named ? { title: named } : {}), ...table(lines.slice(rowsAt, i + 1)) } } });
    } else if (HEADING.test(line)) {
      flush();
      title = clip(plainText(HEADING.exec(line)![1]!), 60);
    } else buffer.push(line);
  }
  flush();
  return {
    parts,
    bubbles: parts.flatMap((p) => (p.type === "bubble" ? [p.text] : [])),
    cards: parts.flatMap((p) => (p.type === "card" ? [p.card] : [])),
  };
}
