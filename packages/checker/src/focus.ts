// A module's focus names queries, metrics and quick actions; each must point at real collections and fields.
import { type Definition, fieldOf, givesNumber } from "@egg/schema";
import { checkQuery } from "./data.ts";
import type { Report } from "./types.ts";

export function checkFocus(def: Definition, report: Report): void {
  def.egg.modules.forEach((m, i) => {
    const focus = m.focus;
    if (!focus) return;
    const at = `/modules/${i}/focus`;
    for (const lane of ["todo", "asks", "ideas"] as const) {
      const q = focus[lane];
      if (!q) continue;
      const c = checkQuery(q, def, "egg.json", `${at}/${lane}`, report);
      if (c && q.aggregate) report("egg.json", `${at}/${lane}/aggregate`, "focus-rows", "A focus lane lists records, so it takes no aggregate");
    }
    (focus.metrics ?? []).forEach((metric, j) => {
      const here = `${at}/metrics/${j}/value`;
      const c = checkQuery(metric.value, def, "egg.json", here, report);
      if (c && !givesNumber(metric.value)) report("egg.json", here, "focus-metric", "A metric is one number, so its query takes an aggregate and no group");
    });
    focus.quick.forEach((a, j) => {
      const here = `${at}/quick/${j}`;
      const c = def.collections[a.collection];
      if (!c) return report("egg.json", `${here}/collection`, "quick-collection", `No collection ${a.collection}`, "INTEGRITY_ERROR");
      for (const id of [...Object.keys(a.data), ...a.ask]) if (!fieldOf(c, id)) report("egg.json", here, "quick-field", `${id} is not a field of ${c.name}`, "INTEGRITY_ERROR");
    });
  });
}
