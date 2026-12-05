// A typed thinker reply into bubbles. Only what it wraps in a <canvas> tag becomes cards.
import { CHART_KINDS } from "@egg/schema";
import { MAX_WORDS, firstSentence, toBubbles } from "./bubbles.ts";
import type { CardDraft } from "./to-card.ts";

export type ReplyPart = { type: "bubble"; text: string } | { type: "card"; card: CardDraft };
export type TypedReply = { parts: ReplyPart[]; bubbles: string[]; cards: CardDraft[] };

const NOTE_MAX = 1200;
const SAID_MAX = 1200;
const FENCE = /^\s*(`{3,}|~{3,})\s*([\w-]*)\s*(.*)$/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
const LIST = /^\s*([-*+]|\d+[.)])\s+/;

/** A link, a markdown link, or a picture (which is dropped). */
const LINK = /!\[[^\]]*\]\([^)]*\)|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>"'`]+/g;
const KEPT = /\uE000(\d+)\uE001/g;

/** Links stay in what is written, so they open from the bubble. Each is held as one word that cleaning and
 * splitting leave alone, and put back after. Speech drops them on its own (speaking.ts). */
function holdLinks(text: string): [string, (said: string) => string] {
  const kept: string[] = [];
  const held = text.replace(LINK, (m) => {
    if (m.startsWith("!")) return "";
    const tail = m.startsWith("[") ? "" : (/[.,;:!?)\]}'"]+$/.exec(m)?.[0] ?? "");
    return `\uE000${kept.push(m.slice(0, m.length - tail.length)) - 1}\uE001${tail}`;
  });
  return [held, (said) => said.replace(KEPT, (_, i: string) => kept[Number(i)] ?? "").replace(/[\uE000\uE001]\d*/g, "")];
}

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
      const kind = CHART_KINDS.find((k) => info.split(/\s+/).includes(k)) ?? "bar";
      const heading = plainText(lines.slice(0, start).join(" "));
      const chartTitle = heading ? { title: clip(heading, 60) } : named;
      return { kind: "chart", content: { ...chartTitle, chart: kind, ...table(lines.slice(start).filter((l) => l.includes("|"))) } };
    }
  }
  return code(lang, body, title);
}

/** Prose the hatchling asked to have on the canvas: note cards, broken at paragraph ends. */
function notes(text: string, title?: string): CardDraft[] {
  const out: string[] = [];
  for (const para of text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)) {
    const last = out.at(-1);
    if (last !== undefined && last.length + para.length + 2 <= NOTE_MAX) out[out.length - 1] = `${last}\n\n${para}`;
    else for (let rest = para; rest; rest = rest.slice(NOTE_MAX)) out.push(rest.slice(0, NOTE_MAX));
  }
  return out.map((t, i) => ({ kind: "note", content: { ...(title && i === 0 ? { title } : {}), text: t } }));
}

/** One paragraph as the words of a bubble. A list or a table keeps its lines. */
function said(para: string): string[] {
  const lines = para.split("\n").filter((line) => !FENCE.test(line) && !TABLE_RULE.test(line));
  const text = lines.some((line) => LIST.test(line) || line.includes("|")) ? lines.map((line) => plainText(line).replace(/^\|\s*|\s*\|$/g, "")).filter(Boolean).join("\n") : plainText(lines.join("\n"));
  const out: string[] = [];
  for (let rest = text; rest; rest = rest.slice(SAID_MAX)) out.push(rest.slice(0, SAID_MAX));
  return out;
}

/** What is said stays in the conversation: up to `maxBubbles` short bubbles, or a lead sentence and then a bubble per paragraph. */
function prose(raw: string, maxBubbles: number): ReplyPart[] {
  const [text, back] = holdLinks(raw);
  return proseHeld(text, maxBubbles).map((p) => (p.type === "bubble" ? { ...p, text: back(p.text) } : p));
}

function proseHeld(text: string, maxBubbles: number): ReplyPart[] {
  const plain = !text.split("\n").some((line) => LIST.test(line) || line.includes("|") || FENCE.test(line));
  const all = plain ? toBubbles(plainText(text)) : [];
  if (plain && all.length <= maxBubbles) return all.map((t) => ({ type: "bubble", text: t }));
  const [first = "", ...later] = text.split(/\n\s*\n/);
  const [head, tail] = plain ? firstSentence(first) : ["", first];
  const lead = toBubbles(plainText(head));
  const short = lead.length === 1 && lead[0]!.split(/\s+/).length <= MAX_WORDS;
  const body = short ? [tail, ...later] : [first, ...later];
  return [...(short ? [lead[0]!] : []), ...body.flatMap(said)].map((t) => ({ type: "bubble", text: t }));
}

/** What is inside a `<canvas>` tag, as cards. Rich forms: a Markdown table, a `chart` block holding a table, `mermaid`, `html`. Other blocks stay as code, and prose is a note. */
function canvas(text: string): ReplyPart[] {
  const lines = text.split("\n");
  const cards: CardDraft[] = [];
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
    if (body) cards.push(...notes(body, takeTitle()));
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fence = FENCE.exec(line);
    if (fence) {
      flush();
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i]!.trim().startsWith(fence[1]!); i++) body.push(lines[i]!);
      cards.push(block(fence[2]!.toLowerCase(), fence[3]!.toLowerCase(), body.join("\n").trim(), takeTitle()));
    } else if (isTableAt(lines, i)) {
      flush();
      const rowsAt = i;
      while (i + 1 < lines.length && lines[i + 1]!.includes("|")) i++;
      const named = takeTitle();
      cards.push({ kind: "table", content: { ...(named ? { title: named } : {}), ...table(lines.slice(rowsAt, i + 1)) } });
    } else if (HEADING.test(line)) {
      flush();
      title = clip(plainText(HEADING.exec(line)![1]!), 60);
    } else buffer.push(line);
  }
  flush();
  return cards.map((card) => ({ type: "card", card }));
}

const CANVAS = /<canvas>([\s\S]*?)(?:<\/canvas>|$)/gi;

/**
 * Parse a typed reply. Its words are bubbles. A card is made only on purpose: what the hatchling wraps in
 * `<canvas>…</canvas>` goes on the canvas, and nothing else does.
 */
export function parseTypedReply(text: string, options: { maxBubbles?: number } = {}): TypedReply {
  const maxBubbles = options.maxBubbles ?? 2;
  const whole = text.replace(/\r\n?/g, "\n");
  const parts: ReplyPart[] = [];
  const say = (words: string) => { if (words.trim()) parts.push(...prose(words.trim(), maxBubbles)); };
  let at = 0;
  for (const m of whole.matchAll(CANVAS)) {
    say(whole.slice(at, m.index));
    parts.push(...canvas(m[1]!));
    at = m.index + m[0].length;
  }
  say(whole.slice(at));
  return {
    parts,
    bubbles: parts.flatMap((p) => (p.type === "bubble" ? [p.text] : [])),
    cards: parts.flatMap((p) => (p.type === "card" ? [p.card] : [])),
  };
}
