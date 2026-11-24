// When a hatchling next runs. The schedule is wall-clock time in the owner's time zone, not the data centre's.
import { nextDue } from "@egg/schema";

type Parts = { y: number; mo: number; d: number; h: number; mi: number; s: number };

function partsIn(tz: string, at: Date): Parts {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, Number(x.value)]));
  return { y: p.year!, mo: p.month!, d: p.day!, h: p.hour!, mi: p.minute!, s: p.second! };
}

/** The instant at which the clock in `tz` shows these parts. */
function instantOf(tz: string, w: Parts): Date {
  const wanted = Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s);
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const p = partsIn(tz, new Date(guess));
    guess += wanted - Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  }
  return new Date(guess);
}

export function validZone(tz: string | null | undefined): string {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

/** null for "manual" and "after-build". `nextDue` reads a Date's local fields, so it is fed the zone's wall clock. */
export function nextRun(schedule: string, after: Date, tz = "UTC"): Date | null {
  if (schedule === "hourly") return nextDue(schedule, after);
  const w = partsIn(tz, after);
  const due = nextDue(schedule, new Date(w.y, w.mo - 1, w.d, w.h, w.mi, w.s));
  if (!due) return null;
  return instantOf(tz, { y: due.getFullYear(), mo: due.getMonth() + 1, d: due.getDate(), h: due.getHours(), mi: due.getMinutes(), s: 0 });
}
