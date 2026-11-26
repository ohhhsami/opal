import { defineBlock } from "../define.ts";
import { child, children, items, oneOf, text } from "../props.ts";
import { ICONS } from "../icons.ts";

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

defineBlock({ name: "Tabs", family: "layout", oneLine: "Parallel content, one tab shown at a time. look side lists the tabs down the left", useWhen: "A page has more than fits: split parallel things into tabs. side for five or more sections", notFor: "Things done in order (use StepFlow)",
  props: { tabs: items({ label: text({ maxWords: 3 }), child: child() }, { min: 2, max: 9 }), look: oneOf(["line", "pills", "side"]).optional() }, editable: ["tabs"],
  rows: (p, c) => (p.look === "side" ? 0 : 1) + Math.max(0, ...(p.tabs as { child: string }[]).map((t) => c.rowsOf(t.child))) });

defineBlock({ name: "Accordion", family: "layout", oneLine: "Titled folds, one open at a time", useWhen: "Several secondary groups the user opens one by one", notFor: "Parallel content seen often (use Tabs)",
  props: { items: items({ label: text({ maxWords: 4 }), child: child() }, { min: 2, max: 8 }) }, editable: ["items"],
  rows: (p, c) => (p.items as unknown[]).length + Math.max(0, ...(p.items as { child: string }[]).map((t) => c.rowsOf(t.child))) });

defineBlock({ name: "Split", family: "layout", oneLine: "Two panes side by side with a handle the user drags to resize", useWhen: "Choosing on one side and reading on the other", props: { left: child(), right: child(), ratio: oneOf(["equal", "wide-left", "wide-right"]).optional() }, editable: [],
  rows: (p, c) => Math.max(c.rowsOf(p.left as string), c.rowsOf(p.right as string)) });

// Blocks that open over the page. At rest each is one button, so its content does not count against the page.
const icon = () => oneOf(ICONS as unknown as [string, ...string[]]).optional();
const over = { label: text({ role: "button" }), icon: icon(), child: child() };
defineBlock({ name: "Drawer", family: "layout", oneLine: "A button that slides a sheet in from the right holding one child", useWhen: "Details, a long form or a second view kept one press away", notFor: "A short confirm (use Dialog)",
  props: { ...over, size: oneOf(["small", "medium", "large"]).optional() }, editable: ["label"], rows: 1 });
defineBlock({ name: "Dialog", family: "layout", oneLine: "A button that opens one child in a card over the page", useWhen: "A short task done on purpose: a form, a choice", notFor: "Content seen often (place it on the page)",
  props: over, editable: ["label"], rows: 1 });
defineBlock({ name: "Popover", family: "layout", oneLine: "A button that opens a small panel under it holding one child", useWhen: "A few settings, a filter bar or a small chart kept out of the way", notFor: "Large content (use Drawer)",
  props: over, editable: ["label"], rows: 1 });
