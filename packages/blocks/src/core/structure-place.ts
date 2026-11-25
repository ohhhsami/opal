// Where a dragged block lands. One rule, four edges: the top or bottom edge of a block puts it above or below,
// the left or right edge puts it beside. The line drawn while dragging is the answer, before the drop.
import { type Component, shortId } from "@egg/schema";
import { childIds, parentOf } from "./structure-edit.ts";

export type Side = "above" | "below" | "left" | "right";
export type Placement = { list: Component[]; /** The block the line is drawn along: the target, or the row it sits in. */ along: string };

/** Parents that lay their children out side by side. */
const ROWS: Record<string, number> = { Columns: 4, Grid: 12, StatRow: 4 };
/** Wrappers a move may make, and so may take away again when one child is left. */
const WRAPPERS = new Set(["Columns", "Stack"]);
/** Blocks that keep their own width beside each other, instead of sharing the page's. */
const SMALL = new Set(["LinkCard", "Button", "Stat", "Sparkline", "Meter", "Trend", "HatchlingChip", "GrowthMarker", "File", "Bookmark"]);

const byId = (list: Component[], id: string) => list.find((c) => c.id === id);
const kids = (c: Component) => c.children as string[];
const setKids = (list: Component[], id: string, fn: (ch: string[]) => string[]) => list.map((c) => (c.id === id ? { ...c, children: fn(kids(c)) } : c));
const isRow = (c: Component | undefined) => !!c && c.component in ROWS;
/** A row whose blocks keep their own width: a line of small things, not columns. */
const isLine = (c: Component | undefined) => !!c && (c.component !== "Columns" || c.ratio === "fit");

function inside(list: Component[], id: string, ancestor: string): boolean {
  const c = byId(list, ancestor);
  return !!c && (ancestor === id || childIds(c).some((ch) => inside(list, id, ch)));
}

/** A wrapper left with one child gives its place to that child; left with none, it goes. */
function tidy(list: Component[], id: string): Component[] {
  const c = byId(list, id);
  if (!c || !WRAPPERS.has(c.component) || kids(c).length > 1) return list;
  const parent = parentOf(list, id);
  if (!parent) return list;
  const next = setKids(list.filter((x) => x.id !== id), parent.id, (ch) => ch.flatMap((x) => (x === id ? kids(c) : [x])));
  return tidy(next, parent.id);
}

const put = (list: Component[], parentId: string, id: string, nextTo: string, after: boolean) =>
  setKids(list, parentId, (ch) => { const out = [...ch]; out.splice(out.indexOf(nextTo) + (after ? 1 : 0), 0, id); return out; });

/** Replaces `target` in its parent with a new wrapper holding the two blocks. */
function wrap(list: Component[], parentId: string, target: string, id: string, component: "Columns" | "Stack", after: boolean, props: Record<string, unknown> = {}): Component[] {
  const wrapper = { id: `${component.toLowerCase()}_${shortId(4)}`, component, ...props, children: after ? [target, id] : [id, target] } as Component;
  return [...setKids(list, parentId, (ch) => ch.map((x) => (x === target ? wrapper.id : x))), wrapper];
}

/** The list after dropping `id` on that side of `target`, or null where it cannot go. */
export function place(list: Component[], id: string, target: string, side: Side): Placement | null {
  const from = parentOf(list, id), moved = byId(list, id), onto = byId(list, target);
  let to = parentOf(list, target);
  if (!from || !to || !moved || !onto || inside(list, target, id)) return null;
  const beside = side === "left" || side === "right", after = side === "below" || side === "right";
  let anchor = target;
  // Above or below a block in a line of small things means above or below the line. In columns it stacks
  // inside that column.
  if (!beside && isRow(to) && isLine(to)) {
    const outer = parentOf(list, to.id);
    if (!outer) return null;
    anchor = to.id;
    to = outer;
  }
  // Beside a whole row joins the row, at that end.
  const joins = beside && anchor === target && isRow(onto) && id !== target;
  const taken = setKids(list, from.id, (ch) => ch.filter((x) => x !== id));
  const done = (next: Component[], along: string) => {
    const tidied = tidy(next, from.id);
    return same(list, tidied) ? null : { list: tidied, along };
  };
  if (joins) {
    if (from.id !== onto.id && kids(onto).length >= ROWS[onto.component]!) return null;
    return done(setKids(taken, onto.id, (ch) => (after ? [...ch, id] : [id, ...ch])), onto.id);
  }
  if (beside === isRow(to)) {
    // The parent already runs this way: the block becomes a sibling.
    if (isRow(to) && from.id !== to.id && kids(to).length >= ROWS[to.component]!) return null;
    return done(put(taken, to.id, id, anchor, after), anchor);
  }
  if (beside) return done(wrap(taken, to.id, anchor, id, "Columns", after, SMALL.has(moved.component) && SMALL.has(onto.component) ? { ratio: "fit" } : {}), anchor);
  return done(wrap(taken, to.id, anchor, id, "Stack", after), anchor);
}

const same = (a: Component[], b: Component[]) => a.length === b.length && a.every((c) => { const d = byId(b, c.id); return !!d && JSON.stringify(c.children) === JSON.stringify(d.children); });

/** Which way a block's parent runs, for the words and arrows of its menu. */
export const runsAcross = (list: Component[], id: string) => isRow(parentOf(list, id));
/** The row a block sits in when that row is columns or a line, so its widths can be switched. */
export const columnsOf = (list: Component[], id: string) => { const p = parentOf(list, id); return p?.component === "Columns" ? p : undefined; };
