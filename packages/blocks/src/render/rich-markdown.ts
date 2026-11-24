// Rich text is stored as light Markdown in a block's `text` prop: paragraphs, headings, lists, quotes, code,
// **bold**, *italic*, ~~strike~~, `code` and [links](https://…). This file turns that text into the editor's
// document and back. No React and no editor code in it, so it can be tested on its own.
import type { JSONContent } from "@tiptap/core";

type Marks = NonNullable<JSONContent["marks"]>;
type Wrap = "bold" | "italic" | "strike";
const SIGN: Record<Wrap, string> = { bold: "**", italic: "*", strike: "~~" };
const WRAPS = ["bold", "italic", "strike"] as const;

// ---- Document to Markdown ----

const escapeText = (text: string) => text.replace(/[\\*`[\]~]/g, "\\$&");
const escapeHref = (href: string) => href.replace(/[()\s]/g, (ch) => encodeURIComponent(ch).replace("(", "%28").replace(")", "%29"));

function codeSpan(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  const pad = /^[ `]|[ `]$/.test(text) ? " " : "";
  return fence + pad + text + pad + fence;
}

function inlineOut(nodes: JSONContent[] = []): string {
  let out = "";
  let link: string | null = null;
  const on = new Set<Wrap>();
  // Signs are toggles when read back, so each mark that starts or stops here writes its sign exactly once.
  const wraps = (want: (type: Wrap) => boolean) => {
    for (const type of WRAPS) if (on.has(type) !== want(type)) { out += SIGN[type]; if (!on.delete(type)) on.add(type); }
  };
  // A link is the outermost mark: the marks inside it open and close within its label.
  const linkTo = (href: string | null) => {
    if (href === link) return;
    wraps(() => false);
    if (link !== null) out += `](${escapeHref(link)})`;
    if (href !== null) out += "[";
    link = href;
  };
  for (const node of nodes) {
    if (node.type === "hardBreak") { out += "\n"; continue; }
    const text = node.text ?? "";
    if (!text) continue;
    const marks = node.marks ?? [];
    const has = (type: string) => marks.some((m) => m.type === type);
    if (has("code")) { linkTo(null); wraps(() => false); out += codeSpan(text); continue; }
    linkTo(has("link") ? String(marks.find((m) => m.type === "link")?.attrs?.href ?? "") : null);
    wraps(has);
    out += escapeText(text);
  }
  linkTo(null);
  wraps(() => false);
  return out;
}

/** A paragraph line that would read back as a heading, a list, a quote or a rule gets a backslash. */
const guardLine = (line: string) => line
  .replace(/^(\s*)(#{1,6}\s|>|[-+](?:\s|$)|-{3,}\s*$)/, "$1\\$2")
  .replace(/^(\s*\d+)(\.(?:\s|$))/, "$1\\$2");

const indent = (text: string, by: number) => text.split("\n").map((line, i) => (i && line ? " ".repeat(by) + line : line)).join("\n");

function blockOut(node: JSONContent): string {
  const kids = node.content ?? [];
  switch (node.type) {
    case "paragraph": return inlineOut(kids).split("\n").map(guardLine).join("\n");
    case "heading": return `${"#".repeat(Math.min(3, Math.max(1, Number(node.attrs?.level ?? 1))))} ${inlineOut(kids).replace(/\n/g, " ")}`;
    case "bulletList": case "orderedList": {
      const start = Number(node.attrs?.start ?? 1);
      return kids.map((item, i) => {
        const marker = node.type === "orderedList" ? `${start + i}. ` : "- ";
        return (marker + indent(blocksOut(item.content ?? [], true), marker.length)).trimEnd();
      }).join("\n");
    }
    case "blockquote": return blocksOut(kids).split("\n").map((line) => (line ? `> ${line}` : ">")).join("\n");
    case "codeBlock": return `\`\`\`${node.attrs?.language ?? ""}\n${kids.map((k) => k.text ?? "").join("")}\n\`\`\``;
    case "horizontalRule": return "---";
    default: return inlineOut(kids);
  }
}

function blocksOut(nodes: JSONContent[], inItem = false): string {
  let out = "";
  nodes.forEach((node, i) => {
    const text = blockOut(node);
    if (!text && !(inItem && i === 0)) return;
    const isList = node.type === "bulletList" || node.type === "orderedList";
    if (i > 0 && (out || inItem)) out += inItem && isList && nodes[i - 1]!.type === "paragraph" ? "\n" : "\n\n";
    out += text;
  });
  return out;
}

export const toMarkdown = (doc: JSONContent): string => blocksOut(doc.content ?? []);

// ---- Markdown to document ----

type Token = { k: "text"; v: string } | { k: "mark"; v: Wrap } | { k: "code"; v: string } | { k: "link"; v: string; href: string } | { k: "br" };

const safeHref = (href: string) => /^(https?:\/\/|mailto:)/i.test(href);

function closingBracket(src: string, from: number): number {
  let depth = 0;
  for (let i = from; i < src.length; i++) {
    if (src[i] === "\\") { i++; continue; }
    if (src[i] === "[") depth++;
    if (src[i] === "]" && --depth === 0) return i;
  }
  return -1;
}

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let text = "";
  const flush = () => { if (text) out.push({ k: "text", v: text }); text = ""; };
  for (let i = 0; i < src.length;) {
    const ch = src[i]!;
    if (ch === "\\" && /[!-/:-@[-`{-~]/.test(src[i + 1] ?? "")) { text += src[i + 1]; i += 2; continue; }
    if (ch === "\n") { flush(); out.push({ k: "br" }); i++; continue; }
    if (ch === "`") {
      const run = /^`+/.exec(src.slice(i))![0];
      const rest = src.slice(i + run.length);
      const end = new RegExp(`(?<!\`)${run}(?!\`)`).exec(rest);
      if (end) {
        let body = rest.slice(0, end.index);
        if (body.length > 2 && body.startsWith(" ") && body.endsWith(" ") && body.trim()) body = body.slice(1, -1);
        flush();
        if (body) out.push({ k: "code", v: body });
        i += run.length + end.index + run.length;
        continue;
      }
      text += run; i += run.length; continue;
    }
    if (ch === "[") {
      const close = closingBracket(src, i);
      const m = close > i ? /^\(([^()\s]*)\)/.exec(src.slice(close + 1)) : null;
      if (m && safeHref(m[1]!)) { flush(); out.push({ k: "link", v: src.slice(i + 1, close), href: m[1]! }); i = close + 1 + m[0].length; continue; }
      text += ch; i++; continue;
    }
    const wrap = src.startsWith("**", i) ? "bold" : ch === "*" ? "italic" : src.startsWith("~~", i) ? "strike" : null;
    if (wrap) { flush(); out.push({ k: "mark", v: wrap }); i += SIGN[wrap].length; continue; }
    text += ch; i++;
  }
  flush();
  // A sign with no partner is ordinary text: "2 * 3" stays as it was written.
  for (const wrap of WRAPS) {
    const at = out.flatMap((t, i) => (t.k === "mark" && t.v === wrap ? [i] : []));
    if (at.length % 2) out[at.at(-1)!] = { k: "text", v: SIGN[wrap] };
  }
  return out;
}

function inlineIn(src: string, base: Marks = []): JSONContent[] {
  const out: JSONContent[] = [];
  const active = new Set<Wrap>();
  const marks = () => [...base, ...[...active].map((type) => ({ type }))];
  const push = (text: string, with_: Marks) => { if (text) out.push(with_.length ? { type: "text", text, marks: with_ } : { type: "text", text }); };
  for (const t of tokenize(src)) {
    if (t.k === "text") push(t.v, marks());
    else if (t.k === "br") out.push({ type: "hardBreak" });
    else if (t.k === "code") push(t.v, [{ type: "code" }]);
    else if (t.k === "mark") { if (!active.delete(t.v)) active.add(t.v); }
    else out.push(...inlineIn(t.v, [...marks().filter((m) => m.type !== "link"), { type: "link", attrs: { href: t.href } }]));
  }
  return out;
}

const FENCE = /^\s*```(.*)$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const QUOTE = /^\s*>\s?(.*)$/;
const ITEM = /^(\s*)([-*+]|\d+\.)(?:\s+(.*))?$/;
const startsBlock = (line: string) => FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || ITEM.test(line);
const leading = (line: string) => line.length - line.trimStart().length;
const withContent = (type: string, content: JSONContent[], attrs?: Record<string, unknown>): JSONContent => ({ type, ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) });

function listIn(lines: string[], start: number): [JSONContent, number] {
  const first = ITEM.exec(lines[start]!)!;
  const at = first[1]!.length;
  const ordered = /\d/.test(first[2]!);
  const same = (line: string | undefined) => { const m = line === undefined ? null : ITEM.exec(line); return m && !RULE.test(line!) && m[1]!.length === at && /\d/.test(m[2]!) === ordered ? m : null; };
  const items: JSONContent[] = [];
  let i = start;
  for (let m = same(lines[i]); m; m = same(lines[i])) {
    const inner = at + m[2]!.length + 1;
    const body = [m[3] ?? ""];
    i++;
    while (i < lines.length) {
      let j = i;
      while (j < lines.length && !lines[j]!.trim()) j++;
      // Lines indented past the marker belong to the item, with any blank lines before them.
      if (j >= lines.length || leading(lines[j]!) <= at) break;
      for (; i < j; i++) body.push("");
      body.push(lines[i]!.slice(Math.min(inner, leading(lines[i]!))));
      i++;
    }
    const content = blocksIn(body);
    if (content[0]?.type !== "paragraph") content.unshift({ type: "paragraph" });
    items.push({ type: "listItem", content });
    let j = i;
    while (j < lines.length && !lines[j]!.trim()) j++;
    if (same(lines[j])) i = j;
  }
  return [ordered ? { type: "orderedList", attrs: { start: Number.parseInt(first[2]!, 10) || 1 }, content: items } : { type: "bulletList", content: items }, i];
}

function blocksIn(lines: string[]): JSONContent[] {
  const out: JSONContent[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    let m: RegExpExecArray | null;
    if (!line.trim()) { i++; continue; }
    if ((m = FENCE.exec(line))) {
      const body: string[] = [];
      for (i++; i < lines.length && !/^\s*```\s*$/.test(lines[i]!); i++) body.push(lines[i]!);
      i++;
      const code = body.join("\n");
      out.push(withContent("codeBlock", code ? [{ type: "text", text: code }] : [], { language: m[1]!.trim() || null }));
    } else if ((m = HEADING.exec(line))) {
      out.push(withContent("heading", inlineIn(m[2]!.trim()), { level: Math.min(3, m[1]!.length) }));
      i++;
    } else if (RULE.test(line)) {
      out.push({ type: "horizontalRule" });
      i++;
    } else if (QUOTE.test(line)) {
      const inner: string[] = [];
      for (; i < lines.length && (m = QUOTE.exec(lines[i]!)); i++) inner.push(m[1]!);
      const content = blocksIn(inner);
      out.push({ type: "blockquote", content: content.length ? content : [{ type: "paragraph" }] });
    } else if (ITEM.test(line)) {
      const [node, next] = listIn(lines, i);
      out.push(node);
      i = next;
    } else {
      const para: string[] = [];
      while (i < lines.length && lines[i]!.trim() && !(para.length && startsBlock(lines[i]!))) para.push(lines[i++]!);
      out.push(withContent("paragraph", inlineIn(para.join("\n"))));
    }
  }
  return out;
}

export function parseMarkdown(text: string): JSONContent {
  const content = blocksIn(text.replace(/\r\n?/g, "\n").split("\n"));
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}
