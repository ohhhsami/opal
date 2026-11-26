import { z } from "zod";
import { defineBlock } from "../define.ts";
import { bool, child, items, oneOf, raw, text } from "../props.ts";

const words = (s: unknown) => (typeof s === "string" ? s.trim().split(/\s+/).filter(Boolean).length : 0);

defineBlock({ name: "Heading", family: "text", oneLine: "A short title inside a page", useWhen: "Naming a group of blocks", notFor: "Explaining what the page does",
  props: { text: text({ role: "heading" }), level: oneOf(["1", "2", "3"]).optional() }, editable: ["text"], rows: (p) => (p.level === "1" ? 2 : 1) });

defineBlock({ name: "Text", family: "text", oneLine: "A paragraph of the user's own writing", useWhen: "The user writes notes here. Place it empty", notFor: "Introductions, instructions or descriptions written by a hatchling",
  props: { text: text({ role: "body", maxWords: 600, rich: true }) }, editable: ["text"], tags: ["user-text"], rows: (p) => Math.max(1, Math.ceil(words(p.text) / 14)) });

defineBlock({ name: "BulletList", family: "text", oneLine: "A bulleted or numbered list the user writes", useWhen: "The user keeps a short list by hand", notFor: "Records (use a collection view)",
  props: { items: items({ text: text({ role: "body", maxWords: 40 }) }, { min: 0, max: 30 }), style: oneOf(["bullet", "number"]).optional() }, editable: ["items"], tags: ["user-text"], rows: (p) => Math.max(1, (p.items as unknown[]).length) });

defineBlock({ name: "Todo", family: "text", oneLine: "A checklist the user ticks by hand", useWhen: "A few loose to-dos on a page", notFor: "Tasks worth tracking (use a collection)",
  props: { items: items({ text: text({ role: "body", maxWords: 20 }), done: bool().optional() }, { min: 0, max: 20 }) }, editable: ["items"], tags: ["user-text"], rows: (p) => Math.max(1, (p.items as unknown[]).length) });

defineBlock({ name: "Quote", family: "text", oneLine: "A quoted passage", useWhen: "The user keeps a quotation", props: { text: text({ role: "body", maxWords: 120 }) }, editable: ["text"], tags: ["user-text"], rows: (p) => Math.max(1, Math.ceil(words(p.text) / 14)) });

defineBlock({ name: "Callout", family: "text", oneLine: "One highlighted line", useWhen: "A single thing that needs attention right now", notFor: "Explaining the interface",
  props: { text: text({ role: "body", maxWords: 20 }), tone: oneOf(["neutral", "info", "good", "warn", "bad"]).optional() }, editable: ["text"], tags: ["explains"], rows: 2 });

defineBlock({ name: "Toggle", family: "text", oneLine: "A title that folds its content away", useWhen: "Secondary content the user opens on demand", props: { title: text({ role: "heading" }), child: child(), open: bool().optional() }, editable: ["title"], rows: (p, c) => 1 + (p.open ? c.rowsOf(p.child as string) : 0) });

defineBlock({ name: "Code", family: "text", oneLine: "A block of code", useWhen: "The user keeps a snippet", props: { code: raw(z.string().max(8000), "source text"), language: oneOf(["text", "js", "ts", "python", "json", "sql", "shell", "html", "css"]).optional() }, editable: ["code"], tags: ["user-text"], rows: (p) => Math.min(12, String(p.code ?? "").split("\n").length + 1) });

defineBlock({ name: "Divider", family: "text", oneLine: "A thin line between groups", useWhen: "Separating two unrelated groups", notFor: "Decoration", props: {}, editable: [], rows: 1 });
