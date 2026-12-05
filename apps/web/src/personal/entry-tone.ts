import type { PersonalRow } from "@egg/schema";

function indexOf(value: string, size: number) {
  let hash = 0;
  for (const c of value) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
  return hash % size;
}

const calendarAccents = ["blue", "violet", "green", "orchid", "slate"] as const;
const itemAccents = ["blue", "green", "amber", "violet"] as const;
export function entryColor(row: PersonalRow) {
  if (row.kind === "calendar") {
    const group = row.category || row.context || row.series || row.key;
    return "var(--calendar-" + (row.tone ?? calendarAccents[indexOf(group, calendarAccents.length)]) + ")";
  }
  const tone = row.tone ?? itemAccents[indexOf(row.category ?? row.series ?? row.key, itemAccents.length)];
  return "var(--egg-tone-" + tone + ")";
}
