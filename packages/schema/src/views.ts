// What each layout of a view needs from its collection.
import { CHART_GROUPABLE, type Collection, DATED, fieldOf, GROUPABLE } from "./collection.ts";
import type { View } from "./page.ts";

/**
 * null when the layout can render. "pick" when a suitable field exists but is not chosen yet.
 * "date" or "select" when the collection has no such field: the switcher offers a one-click fix.
 */
export function layoutNeed(view: View, c: Collection, layout: string): string | null {
  const has = (types: string[]) => c.fields.some((f) => !f.hidden && types.includes(f.type));
  const set = view.layouts;
  const ok = (id: string | undefined, types: string[]) => !!id && types.includes(fieldOf(c, id)?.type ?? "");
  switch (layout) {
    case "board": return ok(set.board?.groupBy, GROUPABLE) ? null : has(GROUPABLE) ? "pick" : "select";
    case "calendar": return ok(set.calendar?.date, DATED) ? null : has(DATED) ? "pick" : "date";
    case "timeline": return ok(set.timeline?.start, DATED) ? null : has(DATED) ? "pick" : "date";
    case "chart": return set.chart && fieldOf(c, set.chart.groupBy) ? null : has(CHART_GROUPABLE) ? "pick" : "select";
    default: return null;
  }
}

