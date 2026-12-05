import type { Collection, Definition, PersonalMapping } from "@egg/schema";

// Older personal plans store one row per meal, appointment or workout without repeating the owner on each row.
export function scheduleSource(c: Collection, def: Definition, participant?: PersonalMapping["owner"]) {
  const views = Object.values(def.views).filter(v => v.collection === c.id && v.layout === "calendar");
  const fields = c.fields.filter(f => !f.hidden);
  const calendarDates = [...new Set(views.map(v => v.layouts.calendar?.date ?? fields.find(f => ["date","date-range"].includes(f.type))?.id).filter(Boolean))];
  const dateFields = fields.filter(f => ["date","date-range"].includes(f.type) && !/deadline|due|created|modified|birth|expires/i.test(f.name));
  const date = calendarDates.length === 1 ? dateFields.find(f => f.id === calendarDates[0]) : dateFields.length === 1 ? dateFields[0] : undefined;
  if (!date) return;
  const name = [c.name, ...views.map(v => v.name ?? "")].join(" ");
  const purpose = c.name + " " + (c.why ?? "");
  const personalPlan = /\b(?:my|personal)\b.*\b(?:schedule|calendar|appointments|itinerary|sessions|plan)\b|\b(?:meal|workout|training|fitness|strength|exercise|care)\s+(?:plans?|schedules?|sessions?)\b/i.test(purpose + " " + name);
  const calendarPlan = /\b(?:schedule[ds]?|itinerar(?:y|ies)|appointments?|bookings?|sessions?)\b/i.test(name) &&
    (views.length > 0 || /\bcalendar\b/i.test(c.icon ?? ""));
  if (!personalPlan && !calendarPlan && !(participant && views.length)) return;
  if (!participant && (/\b(?:staff|team|customers?|clients?|employees?|helpers?|public|availability|shifts?)\b/i.test(purpose + " " + name) ||
    fields.some(f => f.type === "person" || /\b(?:attendees?|participants?|booked for|assignees?|assigned to|owner|customer|client|employee|helper)\b/i.test(f.name)))) return;
  const cancellation = fields.find(f => f.type === "checkbox" && /^cancell?ed$/i.test(f.name));
  const category = fields.find(f => f.type === "select" && /^(slot|category|type|activity type)$/i.test(f.name));
  const end = fields.find(f => f.type === "date" && /^(end|ends at|end time|appointment end|booking end)$/i.test(f.name));
  const mapping: PersonalMapping = {kind:"calendar", owner:participant ?? "workspace", date:date.id, category:category?.id,
    end:end?.id, when:cancellation ? [{field:cancellation.id,is:false}] : []};
  return mapping;
}
