// Fake pages for the harness, one per group of blocks.
import type { Page } from "@egg/schema";

const page = (id: string, components: (Page["components"][number] | Page["components"])[]): Page => ({ id, title: id, order: "m", kind: "page", data: {}, components: components.flat() });
/** A Stack holds eight blocks at most, so a longer demo page is a stack of stacks. */
const stack = (...children: string[]): Page["components"] => {
  if (children.length <= 8) return [{ id: "root", component: "Stack", children }];
  const groups = Array.from({ length: Math.ceil(children.length / 8) }, (_, i) => children.slice(i * 8, i * 8 + 8));
  return [{ id: "root", component: "Stack", children: groups.map((_, i) => `group${i}`) }, ...groups.map((group, i) => ({ id: `group${i}`, component: "Stack", children: group }))];
};

const LONG = Array.from({ length: 9 }, (_, i) => `## Part ${i + 1}\n\nA long read keeps going for a while, with **bold**, *italic* and \`code\` along the way. It wraps over a few lines so the block has something to scroll.\n\n- one\n- two\n  - nested`).join("\n\n");

export const PAGES: Record<string, Page> = {
  text: page("text", [
    stack("h1", "h2", "h3", "quote", "c1", "c2", "c3", "div", "toggle", "code", "bullets", "numbers", "todo", "empty"),
    { id: "h1", component: "Heading", text: "Kitchen plan", level: "1" },
    { id: "h2", component: "Heading", text: "Materials" },
    { id: "h3", component: "Heading", text: "Open questions", level: "3" },
    { id: "quote", component: "Quote", text: "Measure twice, cut once." },
    { id: "c1", component: "Callout", text: "Tiles arrive Friday" },
    { id: "c2", component: "Callout", text: "Plumber booked for Monday", tone: "info" },
    { id: "c3", component: "Callout", text: "Budget is nearly spent", tone: "warn" },
    { id: "div", component: "Divider" },
    { id: "toggle", component: "Toggle", title: "Old measurements", child: "inside" },
    { id: "inside", component: "Quote", text: "Wall A is 3.42 m" },
    { id: "code", component: "Code", code: "const total = rows\n  .map((r) => r.price)\n  .reduce((a, b) => a + b, 0);", language: "ts" },
    { id: "bullets", component: "BulletList", items: [{ text: "Oak worktop" }, { text: "Brass handles" }, { text: "Matte white paint" }] },
    { id: "numbers", component: "BulletList", style: "number", items: [{ text: "Strip the old tiles" }, { text: "Level the floor" }] },
    { id: "todo", component: "Todo", items: [{ text: "Order the sink", done: true }, { text: "Pick a tap" }, { text: "Call the electrician" }] },
    { id: "empty", component: "BulletList", items: [] },
  ]),
  rich: page("rich", [
    stack("t0", "t1", "t2", "read"),
    { id: "t0", component: "Heading", text: "Notes" },
    { id: "t1", component: "Text", text: "A paragraph with **bold**, *italic*, `code` and a [link](https://example.com).\n\n- first\n- second\n\n1. one\n2. two\n\n> quoted" },
    { id: "t2", component: "Text", text: "" },
    { id: "read", component: "Reading", size: "medium", text: LONG },
  ]),
  media: page("media", [
    stack("img", "img2", "file", "file2", "mark", "mark2", "d1", "d2", "d3", "embed"),
    { id: "img", component: "Image", src: "att_kitchen", alt: "Kitchen", size: "small" },
    { id: "img2", component: "Image", src: "" },
    { id: "file", component: "File", file: "att_quote_pdf", label: "Plumber quote" },
    { id: "file2", component: "File", file: "" },
    { id: "mark", component: "Bookmark", url: "https://www.example.com/tiles/white", title: "White tiles" },
    { id: "mark2", component: "Bookmark", url: "https://example.org/a" },
    { id: "d1", component: "Diagram", size: "small", mermaid: "flowchart LR\n  A[Measure] --> B{Fits?}\n  B -- yes --> C[Order]\n  B -- no --> D[Redraw]\n  D --> A" },
    { id: "d2", component: "Diagram", size: "small", mermaid: "sequenceDiagram\n  Owner->>Hatchling: Add a budget\n  Hatchling-->>Owner: Done" },
    { id: "d3", component: "Diagram", size: "small", mermaid: "flowchart LR\n  A[broken --> " },
    { id: "embed", component: "Embed", size: "small", html: "<div id=\"box\" style=\"display:grid;place-items:center;height:100%;border-radius:var(--egg-radius);background:var(--egg-accent-soft);color:var(--egg-accent);font-weight:600\">static</div><script>var out=[];try{out.push('parent:'+typeof parent.document)}catch(e){out.push('parent:blocked')}try{localStorage.x=1;out.push('storage:open')}catch(e){out.push('storage:blocked')}fetch('https://example.com/').then(function(){out.push('net:open')},function(){out.push('net:blocked')}).then(function(){document.getElementById('box').textContent=out.join(' ')})</script>" },
  ]),
  sheet: page("sheet", [
    stack("sh", "sh2"),
    { id: "sh", component: "Sheet", columns: 5, rows: 12, size: "small", cells: { A1: "Rent", B1: "1200", A2: "Food", B2: "430.5", A3: "Train", B3: "89", A4: "Total", B4: "=sum(B1:B3)", C4: "=B4/3", D1: "=B1+B2", D2: "=D3", D3: "=D2", D4: "=concat(A1, \" + \", A2)", E1: "=round(C4, 1)" } },
    { id: "sh2", component: "Sheet", columns: 12, rows: 40, cells: { A1: "Wide and tall", L40: "end" } },
  ]),
  deck: page("deck", [
    { id: "root", component: "Deck", children: ["s1", "s2", "s3"] },
    { id: "s1", component: "Slide", title: "Kitchen plan", children: ["s1a", "s1n"] },
    { id: "s1a", component: "BulletList", items: [{ text: "Budget" }, { text: "Timeline" }, { text: "Materials" }] },
    { id: "s1n", component: "SpeakerNotes", text: "Open with the **budget**." },
    { id: "s2", component: "Slide", title: "Timeline", children: ["s2a"] },
    { id: "s2a", component: "Diagram", size: "small", mermaid: "flowchart LR\n  Strip --> Level --> Tile --> Paint" },
    { id: "s3", component: "Slide", children: ["s3a", "s3n"] },
    { id: "s3a", component: "Heading", text: "Questions", level: "1" },
    { id: "s3n", component: "SpeakerNotes", text: "" },
  ]),
};
