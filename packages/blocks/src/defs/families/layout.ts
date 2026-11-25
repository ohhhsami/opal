import { defineBlock } from "../define.ts";
import { child, children, items, oneOf, text } from "../props.ts";

const sum = (ids: unknown, rowsOf: (id: string) => number) => (ids as string[]).reduce((n, id) => n + rowsOf(id), 0);
const max = (ids: unknown, rowsOf: (id: string) => number) => Math.max(0, ...(ids as string[]).map(rowsOf));

defineBlock({ name: "Page", family: "layout", oneLine: "The root of every page. Its children stack top to bottom and must fit the panel", useWhen: "Always: the component with id root", allowedParents: ["Surface"],
  props: { children: children({ max: 8 }) }, editable: [], rows: (p, c) => sum(p.children, c.rowsOf) });

defineBlock({ name: "Section", family: "layout", oneLine: "A titled group of blocks", useWhen: "Grouping related blocks under a short title", props: { title: text({ role: "heading" }).optional(), children: children({ max: 8 }) }, editable: ["title"],
  rows: (p, c) => (p.title ? 1 : 0) + sum(p.children, c.rowsOf) });

defineBlock({ name: "Columns", family: "layout", oneLine: "Blocks side by side. They share the width, or with ratio fit each keeps its own", useWhen: "Two to four things worth seeing next to each other. Use ratio fit for small things such as link cards", props: { children: children({ max: 4 }), ratio: oneOf(["equal", "wide-left", "wide-right", "fit"]).optional() }, editable: [],
  rows: (p, c) => max(p.children, c.rowsOf) });

defineBlock({ name: "Stack", family: "layout", oneLine: "Blocks one above another, without a title", useWhen: "Stacking inside a column", props: { children: children({ max: 8 }) }, editable: [], rows: (p, c) => sum(p.children, c.rowsOf) });

defineBlock({ name: "Grid", family: "layout", oneLine: "Blocks in an even grid", useWhen: "Many small equal things, such as link cards", props: { children: children({ max: 12 }), columns: oneOf(["2", "3", "4"]).optional() }, editable: [],
  rows: (p, c) => { const ids = p.children as string[]; const n = Number(p.columns ?? 3); let total = 0; for (let i = 0; i < ids.length; i += n) total += max(ids.slice(i, i + n), c.rowsOf); return total; } });

defineBlock({ name: "Tabs", family: "layout", oneLine: "Parallel content, one tab shown at a time", useWhen: "A page has more than fits: split parallel things into tabs", notFor: "Things done in order (use StepFlow)",
  props: { tabs: items({ label: text({ maxWords: 3 }), child: child() }, { min: 2, max: 7 }) }, editable: ["tabs"],
  rows: (p, c) => 1 + Math.max(0, ...(p.tabs as { child: string }[]).map((t) => c.rowsOf(t.child))) });

defineBlock({ name: "Split", family: "layout", oneLine: "Two panes side by side, a list and a detail", useWhen: "Choosing on one side and reading on the other", props: { left: child(), right: child(), ratio: oneOf(["equal", "wide-left", "wide-right"]).optional() }, editable: [],
  rows: (p, c) => Math.max(c.rowsOf(p.left as string), c.rowsOf(p.right as string)) });
