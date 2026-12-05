import { scopeAllows } from "@egg/schema";
import type { Collection, Definition, Field, PersonalMapping } from "@egg/schema";

/** Also used before replaying a discovered binding against a changed definition. */
export function mappingProblems(c: Collection, m: PersonalMapping, def: Definition, read?: string[]): string[] {
  const errors: string[] = [];
  const field = (id: string | undefined, types?: Field["type"][], collection = c) => {
    const f = collection.fields.find((f) => f.id === id && !f.hidden);
    if (!f || (types && !types.includes(f.type))) errors.push(`Unusable field ${id ?? "(missing)"} on ${collection.name}`);
    if (f && read && !scopeAllows(read, collection.id, f.id))
      errors.push(`Reading ${collection.id}.${f.id} is outside this helper's scope`);
    return f;
  };
  const check = (condition: PersonalMapping["when"][number]) => {
    const f = field(condition.field, typeof condition.is === "boolean" ? ["checkbox"] : ["person", "text", "select", "email"]);
    if (f?.type === "select" && !f.options?.some((o) => o.id === condition.is)) errors.push("Use a stable option ID");
  };
  const owner = m.owner;
  if (owner !== "workspace") check(owner);
  else if (m.kind !== "calendar") errors.push("Collection-wide ownership is for a personal schedule");
  if(m.category)field(m.category,["select"]);
  if (owner !== "workspace" && (owner.is === false || owner.is === "")) errors.push("Owner participation needs positive evidence");
  if (m.kind === "curios" && !m.curation) errors.push("Curios need an original and an image");
  if (m.curation) {
    if (m.kind !== "curios") errors.push("Curation belongs to Curios");
    field(m.curation.url, ["url"]);
    field(m.curation.image, ["url", "image", "file"]);
    if (m.curation.price) field(m.curation.price, ["money"]);
    if (m.curation.publisher) field(m.curation.publisher, ["text"]);
  }
  if (m.sameAs) field(m.sameAs, ["relation"]);
  if (m.examples && owner !== "workspace") {
    const qualifies = (values: Record<string, string | boolean>) => [owner, ...m.when].every((p) => values[p.field] === p.is);
    for (const values of [m.examples.include, m.examples.exclude]) for (const id of Object.keys(values)) field(id);
    if (!qualifies(m.examples.include) || qualifies(m.examples.exclude) || m.examples.exclude[owner.field] === owner.is)
      errors.push("Examples must distinguish the owner's role from another actor");
  }
  m.when.forEach(check);
  if (m.done) check(m.done);
  field(m.title ?? c.title, ["text"]);
  if (m.date || m.kind === "calendar" || m.repeat || m.kind === "live") field(m.date, ["date", "date-range"]);
  if (m.end) {
    field(m.end, ["date"]);
    if (m.kind !== "calendar") errors.push("An appointment end belongs to Calendar");
  }
  if (m.party || m.kind === "waiting") field(m.party, ["text", "person", "email"]);
  if (m.original || m.kind === "passes") field(m.original, ["text", "file", "relation"]);
  if (m.children || m.kind === "lists") {
    const children = field(m.children, ["relation"]);
    const target = children?.to && def.collections[children.to];
    if (m.checked && target) field(m.checked, ["checkbox"], target);
  }
  if (m.mail) {
    field(m.mail.contact, ["text"]);
    field(m.mail.booking, ["text"]);
  }
  if (m.identity) {
    field(m.identity.account, ["text", "email"]);
    field(m.identity.subject, ["text", "relation"]);
  }
  if (m.repeat)
    try {
      new Intl.DateTimeFormat("en", { timeZone: m.repeat.zone });
    } catch {
      errors.push("Unknown series time zone");
    }
  if (m.kind === "live" && !m.activity) errors.push("Live needs a bounded, ordered activity");
  if (m.activity) {
    field(m.activity.updated, ["date"]);
    field(m.activity.end, ["date"]);
    field(m.activity.sequence, ["number"]);
    check(m.activity.terminal);
  }
  return errors;
}
