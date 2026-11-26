import { defineBlock } from "../define.ts";
import { bound, children, number, oneOf, text } from "../props.ts";

const format = () => oneOf(["number", "money", "percent", "duration"]).optional();

defineBlock({ name: "Stat", family: "summary", oneLine: "One number with a label", useWhen: "A single figure the user checks often", notFor: "Several figures side by side (use StatRow)",
  allowedParents: ["StatRow", "Section", "Columns", "Grid", "Stack", "Slide", "Popover", "Drawer", "Dialog", "Accordion", "Toggle", "Tabs"],
  props: { label: text({ maxWords: 3 }), value: bound("number"), format: format(), trend: bound("number").optional() }, editable: ["label"], tags: ["summary"], rows: 2 });

defineBlock({ name: "StatRow", family: "summary", oneLine: "Up to four Stats in a row", useWhen: "The few figures that sum up a page. At most one per page", notFor: "More than four figures",
  props: { children: children({ max: 4 }) }, editable: [], rows: 3 });

defineBlock({ name: "Sparkline", family: "summary", oneLine: "A tiny line of a grouped query", useWhen: "Showing direction over time in one line of space", props: { label: text({ maxWords: 3 }), data: bound("groups") }, editable: ["label"], tags: ["summary"], rows: 2 });

defineBlock({ name: "Meter", family: "summary", oneLine: "A number against a maximum, as a bar", useWhen: "Progress toward a known limit or goal", props: { label: text({ maxWords: 3 }), value: bound("number"), max: number({ min: 0 }), format: format() }, editable: ["label", "max"], tags: ["summary"], rows: 2 });

defineBlock({ name: "Trend", family: "summary", oneLine: "A number and its change from a previous one", useWhen: "Comparing this period with the last", props: { label: text({ maxWords: 3 }), value: bound("number"), previous: bound("number"), format: format() }, editable: ["label"], tags: ["summary"], rows: 2 });

defineBlock({ name: "Leaderboard", family: "summary", oneLine: "The top groups of a grouped query, ranked", useWhen: "Showing which few groups are largest", props: { label: text({ maxWords: 3 }), data: bound("groups"), limit: number({ min: 3, max: 8 }).optional(), format: format() }, editable: ["label"],
  rows: (p) => 1 + ((p.limit as number) ?? 5) });
