import type { PersonalRow } from "@egg/schema";
export function entryColor(row: PersonalRow) {
  if (row.tone) return "var(--egg-tone-" + row.tone + ")";
  const palette = ["blue", "green", "amber", "violet"];
  let hash = 0;
  for (const c of row.category ?? row.series ?? row.key) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
  return "var(--egg-tone-" + palette[hash % palette.length] + ")";
}
