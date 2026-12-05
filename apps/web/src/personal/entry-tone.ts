import type { PersonalRow } from "@egg/schema";

function indexOf(value: string, size: number) {
  let hash = 0;
  for (const c of value) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
  return hash % size;
}

const calendarAccents = ["blue", "orange", "green", "violet", "teal", "orchid", "amber"] as const;
const itemAccents = ["blue", "green", "amber", "violet"] as const;
function calendarTone(row: PersonalRow) {
  const identity = row.category || row.series || row.key;
  return row.tone ?? calendarAccents[indexOf(identity, calendarAccents.length)]!;
}
export function entryColor(row: PersonalRow) {
  if (row.kind === "calendar") return "var(--calendar-" + calendarTone(row) + ")";
  const tone = row.tone ?? itemAccents[indexOf(row.category ?? row.series ?? row.key, itemAccents.length)];
  return "var(--egg-tone-" + tone + ")";
}
export function calendarPaint(row: PersonalRow) {
  const tone = calendarTone(row);
  return { "--event-color": "var(--calendar-" + tone + ")", "--event-glint": "var(--glint-" + tone + ")" };
}
