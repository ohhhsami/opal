import { defineBlock } from "../define.ts";
import { CHART_KINDS, LAYOUTS } from "@egg/schema";
import { z } from "zod";
import { bool, bound, number, oneOf, raw, text, viewRef } from "../props.ts";

export const VIEW_ROWS = { small: 6, medium: 10, large: 14, fill: 16 } as const;
const size = () => oneOf(["small", "medium", "large", "fill"]).optional();
const rows = (p: Record<string, unknown>) => VIEW_ROWS[(p.size as keyof typeof VIEW_ROWS) ?? "medium"];

defineBlock({ name: "CollectionView", family: "collection", oneLine: "A saved view of a collection, drawn in the one layout the view names",
  useWhen: "Showing records. The default way to show a collection. Leave offer out: the view shows one way. Set offer only when the user asked to switch, or the work truly needs a second way of seeing the same records", notFor: "A single number (use Stat)",
  props: { view: viewRef(), size: size(), offer: raw(z.array(z.enum(LAYOUTS)).min(1).max(3), 'the few other layouts the user may switch to, e.g. ["board"]. Usually left out').optional(), switcher: bool().optional() }, editable: [], rows });

const PINNED: [string, string, string][] = [
  ["Table", "table", "Rows and columns"], ["Cards", "cards", "A grid of cards"], ["Board", "board", "Columns grouped by a select or relation field"],
  ["Calendar", "calendar", "A month of records placed by a date field"], ["Timeline", "timeline", "Records as bars over time"],
  ["List", "list", "A compact list, one line per record"], ["Gallery", "gallery", "Large image cards"],
];
for (const [name, layout, oneLine] of PINNED) {
  defineBlock({ name, family: "collection", oneLine: `${oneLine}. Always the ${layout} layout of a view`, useWhen: `The data should only ever be seen as a ${layout}`, notFor: "Most cases (use CollectionView so the user can switch)",
    props: { view: viewRef(), size: size() }, editable: [], rows });
}

defineBlock({ name: "Chart", family: "collection", oneLine: "A chart of a grouped query", useWhen: "Comparing groups, tracking change, or showing shares and stages",
  notFor: "A single figure (use Stat). Diagrams (use Diagram)",
  props: { data: bound("groups"), kind: oneOf(CHART_KINDS).optional(), target: number({ min: 0 }).optional(), label: text({ role: "label" }).optional(), format: oneOf(["number", "money", "percent"]).optional(), size: oneOf(["small", "medium", "large"]).optional() },
  editable: ["label", "kind"], rows: (p) => ({ small: 5, medium: 8, large: 11 })[(p.size as "small") ?? "medium"] });

defineBlock({ name: "CompareChart", family: "collection", oneLine: "Two periods joined by group, with change in each amount",
  useWhen: "Seeing which categories rose or fell between two comparable periods",
  props: { data: bound("groups"), previous: bound("groups"), label: text(), currentLabel: text(), previousLabel: text() },
  editable: ["label", "currentLabel", "previousLabel"], rows: 8 });
