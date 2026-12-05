import { z } from "zod";
import type { EggTool } from "../runs/driver.ts";
import type { Services } from "../services.ts";
import { instant, localDay, range } from "./time.ts";

export function agendaTool(s: Services, offer?: (place: "calendar" | "tasks") => import("./view-fit.ts").ViewFit): EggTool {
  return {
    name: "personal_agenda", readOnly: true, label: () => "checking your agenda",
    description: "Read the owner's Calendar commitments and open My Tasks, including recurring care. Calendar defaults to the next 90 days. With no dates, tasks include overdue and undated items. Give inclusive start and end dates to see calendar entries and tasks due in that period. For one day use the same date twice. Set suggest=true only if an overview or ongoing planning would help. A factual question alone needs the answer. For a task lookup set view to tasks.",
    shape: { suggest:z.boolean().optional(), view: z.enum(["calendar", "tasks"]).optional(), start: z.iso.date().optional(), end: z.iso.date().optional(), zone: z.string().optional() },
    handler: async ({ start, end, zone, view, suggest }) => {
      const w = range(String(zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone), start as string | undefined, end as string | undefined);
      const rows = s.personal.sourceRows(w).filter(row => {
        if (row.kind === "calendar") return true;
        if (row.kind !== "tasks") return false;
        if (!start && !end) return true;
        if (!row.date) return false;
        const due = localDay(row.date, w.zone);
        return due >= w.start && due <= w.end;
      });
      const time = (date?: string) => date ? instant(date, w.zone) : Infinity;
      rows.sort((a, b) => time(a.date) - time(b.date) || a.title.localeCompare(b.title));
      const place = view === "tasks" ? "tasks" : "calendar";
      const fit = suggest === true && ((!start && !end) || rows.some(r => r.kind === place)) ? offer?.(place) : undefined;
      return JSON.stringify({
        fit, zone: w.zone, start: w.start, end: w.end,
        entries: rows.map(({ kind, title, date, endsAt, repeat, source, context }) => ({ kind, title, date, endsAt, repeat, source, context })),
      });
    },
  };
}
