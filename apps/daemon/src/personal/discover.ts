import { scheduleSource } from "./schedule-source.ts";
import type { Collection, Definition, Field, PersonalMapping } from "@egg/schema";

// Recognise explicit roles. A date, progress column, or module name alone means nothing.
export function discover(c: Collection, def?: Definition): PersonalMapping[] {
  const one = (names: string[], types: Field["type"][]) => {
    const hits = c.fields.filter((f) => !f.hidden && types.includes(f.type) && names.includes(f.name.trim().toLowerCase()));
    return hits.length === 1 ? hits[0] : undefined;
  };
  const role = (names: string[]) => {
    const f = one(names, ["select", "person", "checkbox", "text"]);
    if (!f) return;
    if (f.type === "checkbox") return { field: f.id, is: true };
    if (f.type === "select") {
      const owner = f.options?.find((o) => /^(me|owner|user|you)$/i.test(o.name));
      return owner && { field: f.id, is: owner.id };
    }
    return { field: f.id, is: "owner" };
  };
  const mappings: PersonalMapping[] = [];
  const assignee = role(["assigned to", "assignee", "assigned to me", "action owner"]);
  const attendee = role(["attendee", "booked for", "participant", "i attend", "appointment owner"]);
  const start = one(
    ["start", "starts at", "appointment date", "scheduled start", "appointment time", "booking date"],
    ["date", "date-range"],
  );
  const date = one(["due", "due date", "deadline"], ["date"]);
  const done = one(["done", "completed", "complete"], ["checkbox"]);
  const cancelled = one(["cancelled", "canceled"], ["checkbox"]);
  if (attendee && start)
    mappings.push({
      kind: "calendar",
      owner: attendee,
      date: start.id,
      end: one(["ends at", "end time", "appointment end", "booking end"], ["date"])?.id,
      when: cancelled ? [{ field: cancelled.id, is: false }] : [],
    });
  if (def && !mappings.some(m => m.kind === "calendar")) {
    const schedule = scheduleSource(c, def, attendee);
    if (schedule) mappings.push(schedule);
  }
  if (assignee && done)
    mappings.push({
      kind: "tasks",
      owner: assignee,
      when: cancelled ? [{ field: cancelled.id, is: false }] : [],
      done: { field: done.id, is: true },
      date: date?.id,
    });
  return mappings;
}
