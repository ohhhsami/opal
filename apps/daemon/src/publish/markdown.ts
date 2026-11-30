// Markdown to plain HTML, for a text file published as a document. Small on purpose: headings, lists, quotes,
// code, links, bold and italic. Anything else stays as the text it is.
const esc = (text: string): string => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function inline(text: string): string {
  return esc(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" rel="noopener" target="_blank">$1</a>');
}

export function markdownToHtml(source: string): string {
  const out: string[] = [];
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  let para: string[] = [];
  let list: "ul" | "ol" | null = null;
  const flush = (): void => { if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`); para = []; };
  const endList = (): void => { if (list) out.push(`</${list}>`); list = null; };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (line.startsWith("```")) {
      flush(); endList();
      const code: string[] = [];
      for (i += 1; i < lines.length && !lines[i]!.startsWith("```"); i += 1) code.push(lines[i]!);
      out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const item = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(line);
    if (heading) { flush(); endList(); out.push(`<h${heading[1]!.length}>${inline(heading[2]!)}</h${heading[1]!.length}>`); }
    else if (item) {
      flush();
      const kind = item[1] ? "ul" : "ol";
      if (list !== kind) { endList(); out.push(`<${kind}>`); list = kind; }
      out.push(`<li>${inline(item[3]!)}</li>`);
    } else if (/^>\s?/.test(line)) { flush(); endList(); out.push(`<blockquote><p>${inline(line.replace(/^>\s?/, ""))}</p></blockquote>`); }
    else if (/^\s*(---|\*\*\*)\s*$/.test(line)) { flush(); endList(); out.push("<hr>"); }
    else if (!line.trim()) { flush(); endList(); }
    else { endList(); para.push(line.trim()); }
  }
  flush(); endList();
  return out.join("\n");
}

/** A document as one page that reads well on its own. The text sits in <article>, which is what an editor takes in. */
export function documentPage(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>
body{margin:0;background:white;color:oklch(0.19 0.02 285);font:17px/1.6 "Geist",ui-sans-serif,system-ui,sans-serif}
main{width:min(720px,calc(100% - 48px));margin:0 auto;padding:72px 0 120px}
h1.title{font:400 44px/1.1 "Instrument Serif",ui-serif,Georgia,serif;margin:0 0 28px}
article>*{margin:0 0 .8em}article h1,article h2,article h3{line-height:1.2;margin-top:1.4em}
a{color:oklch(0.54 0.22 268)}blockquote{margin-left:0;padding-left:16px;box-shadow:inset 3px 0 0 oklch(0.54 0.22 268)}
code{background:oklch(0.54 0.22 268 / .09);border-radius:6px;padding:1px 5px;font-size:.92em}pre{background:oklch(0.54 0.22 268 / .09);border-radius:14px;padding:14px 16px;overflow:auto}pre code{background:none;padding:0}img{max-width:100%}
</style></head><body><main><h1 class="title">${esc(title)}</h1><article>${body}</article></main></body></html>`;
}
