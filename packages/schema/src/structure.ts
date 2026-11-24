// Fixing fields (E17). Planning is pure: given the definition and an action it returns the files that change
// and, where stored values must be rewritten, a migration. The daemon previews, applies and records it.
import { z } from "zod";
import type { Collection, Field, FieldType, Option } from "./collection.ts";
import { FIELD_TYPES } from "./collection.ts";
import { toText } from "./convert.ts";
import type { Definition } from "./definition.ts";
import { slug } from "./ids.ts";
import type { View } from "./page.ts";

const ref = { collection: z.string(), field: z.string() };
export const StructureAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("rename"), ...ref, name: z.string().min(1).max(40) }),
  z.strictObject({ action: z.literal("renameCollection"), collection: z.string(), name: z.string().min(1).max(40) }),
  z.strictObject({ action: z.literal("renameOption"), ...ref, option: z.string(), name: z.string().min(1).max(40) }),
  z.strictObject({ action: z.literal("add"), collection: z.string(), name: z.string().min(1).max(40), type: z.enum(FIELD_TYPES), to: z.string().optional() }),
  z.strictObject({ action: z.literal("changeType"), ...ref, type: z.enum(FIELD_TYPES), currency: z.string().length(3).optional() }),
  z.strictObject({ action: z.literal("split"), ...ref, names: z.array(z.string().min(1).max(40)).min(2).max(6), separator: z.string().max(8).default(" ") }),
  z.strictObject({ action: z.literal("merge"), collection: z.string(), fields: z.array(z.string()).min(2).max(6), name: z.string().min(1).max(40), joiner: z.string().max(8).default(" ") }),
  z.strictObject({ action: z.literal("toOptions"), ...ref }),
  z.strictObject({ action: z.literal("toCollection"), ...ref, name: z.string().min(1).max(40) }),
  z.strictObject({ action: z.literal("delete"), ...ref }),
  z.strictObject({ action: z.literal("mergeCollections"), from: z.string(), into: z.string(), map: z.record(z.string(), z.string()) }),
]);
export type StructureAction = z.infer<typeof StructureAction>;

export const Migration = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("split"), collection: z.string(), from: z.string(), into: z.array(z.string()), separator: z.string() }),
  z.strictObject({ kind: z.literal("merge"), collection: z.string(), from: z.array(z.string()), into: z.string(), joiner: z.string() }),
  z.strictObject({ kind: z.literal("text-to-select"), collection: z.string(), field: z.string(), options: z.array(z.strictObject({ id: z.string(), name: z.string() })) }),
  z.strictObject({ kind: z.literal("select-to-relation"), collection: z.string(), field: z.string(), to: z.string(), title: z.string(), records: z.array(z.strictObject({ option: z.string(), record: z.string(), name: z.string() })) }),
  z.strictObject({ kind: z.literal("merge-collections"), from: z.string(), into: z.string(), map: z.record(z.string(), z.string()) }),
]);
export type Migration = z.infer<typeof Migration>;

export const MigrationFile = z.strictObject({ id: z.string(), why: z.string().max(200).optional(), migration: Migration });
export type MigrationFile = z.infer<typeof MigrationFile>;

export type StructurePlan = {
  summary: string;
  collections: Collection[];
  views: View[];
  migration?: Migration;
  /** Additive changes apply directly when a hatchling makes them; the rest wait for the user. */
  destructive: boolean;
};

export class StructureError extends Error {}

function freshFieldId(collection: Collection, name: string, taken: string[] = []): string {
  const base = `f_${slug(name)}`;
  const used = new Set([...collection.fields.map((f) => f.id), ...taken]);
  if (!used.has(base)) return base;
  for (let i = 2; ; i++) if (!used.has(`${base}_${i}`)) return `${base}_${i}`;
}

const optionId = (name: string, taken: Set<string>): string => {
  const base = `o_${slug(name)}`;
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}_${i}`;
  taken.add(id);
  return id;
};

/** Swap a field for others wherever a view lists it. */
function replaceInViews(definition: Definition, collection: string, remove: string[], add: string[]): View[] {
  const out: View[] = [];
  for (const view of Object.values(definition.views)) {
    if (view.collection !== collection || !view.fields.some((f) => remove.includes(f))) continue;
    const at = view.fields.findIndex((f) => remove.includes(f));
    const fields = view.fields.filter((f) => !remove.includes(f));
    fields.splice(at, 0, ...add);
    out.push({ ...view, fields });
  }
  return out;
}

export function planStructure(definition: Definition, action: StructureAction, context: { distinct?: string[]; newRecordIds?: string[] } = {}): StructurePlan {
  if (action.action === "mergeCollections") {
    const from = definition.collections[action.from], into = definition.collections[action.into];
    if (!from || !into) throw new StructureError("Both collections must exist");
    return { summary: `Merge ${from.name} into ${into.name}`, collections: [], views: [], destructive: true, migration: { kind: "merge-collections", from: from.id, into: into.id, map: action.map } };
  }
  const collection = definition.collections[action.collection];
  if (!collection) throw new StructureError(`No collection ${action.collection}`);
  const patch = (fields: Field[], extra: Partial<Collection> = {}): Collection => ({ ...collection, ...extra, fields });
  if (action.action === "renameCollection") {
    return { summary: `Rename ${collection.name} to ${action.name}`, collections: [patch(collection.fields, { name: action.name })], views: [], destructive: false };
  }
  if (action.action === "add") {
    const field: Field = { id: freshFieldId(collection, action.name), name: action.name, type: action.type };
    if (action.type === "select" || action.type === "multi-select") field.options = [];
    if (action.type === "relation") field.to = action.to ?? collection.id;
    return { summary: `Add ${action.name}`, collections: [patch([...collection.fields, field])], views: [], destructive: false };
  }
  if (action.action === "merge") {
    const sources = action.fields.map((id) => collection.fields.find((f) => f.id === id));
    if (sources.some((f) => !f)) throw new StructureError("Every field to merge must exist");
    const into = freshFieldId(collection, action.name);
    const fields = collection.fields.map((f) => (action.fields.includes(f.id) ? { ...f, hidden: true } : f));
    const at = fields.findIndex((f) => f.id === action.fields[0]);
    fields.splice(at, 0, { id: into, name: action.name, type: "text" });
    const title = action.fields.includes(collection.title) ? into : collection.title;
    return {
      summary: `Merge ${sources.map((f) => f!.name).join(" and ")} into ${action.name}`,
      collections: [patch(fields, { title })], views: replaceInViews(definition, collection.id, action.fields, [into]), destructive: true,
      migration: { kind: "merge", collection: collection.id, from: action.fields, into, joiner: action.joiner },
    };
  }
  const field = collection.fields.find((f) => f.id === action.field);
  if (!field) throw new StructureError(`No field ${action.field}`);
  const swap = (next: Field) => collection.fields.map((f) => (f.id === field.id ? next : f));
  switch (action.action) {
    case "rename":
      return { summary: `Rename ${field.name} to ${action.name}`, collections: [patch(swap({ ...field, name: action.name }))], views: [], destructive: false };
    case "renameOption":
      return { summary: `Rename an option of ${field.name}`, collections: [patch(swap({ ...field, options: field.options?.map((o) => (o.id === action.option ? { ...o, name: action.name } : o)) }))], views: [], destructive: false };
    case "delete": {
      if (collection.title === field.id) throw new StructureError("The title field cannot be removed");
      return { summary: `Remove ${field.name}`, collections: [patch(swap({ ...field, hidden: true }))], views: replaceInViews(definition, collection.id, [field.id], []), destructive: true };
    }
    case "changeType": {
      const next: Field = { id: field.id, name: field.name, type: action.type as FieldType, why: field.why };
      if (action.type === "money") next.currency = action.currency ?? field.currency ?? "USD";
      if (action.type === "select" || action.type === "multi-select") next.options = field.options ?? [];
      if (action.type === "relation") next.to = field.to ?? collection.id;
      if (action.type === "formula") next.formula = field.formula ?? "";
      return { summary: `Change ${field.name} to ${action.type}`, collections: [patch(swap(next))], views: [], destructive: true };
    }
    case "split": {
      const ids: string[] = [];
      for (const name of action.names) ids.push(freshFieldId(collection, name, ids));
      const parts: Field[] = action.names.map((name, i) => ({ id: ids[i]!, name, type: "text" }));
      const fields = collection.fields.flatMap((f) => (f.id === field.id ? [{ ...f, hidden: true }, ...parts] : [f]));
      return {
        summary: `Split ${field.name} into ${action.names.join(" and ")}`,
        collections: [patch(fields, { title: collection.title === field.id ? ids[0]! : collection.title })],
        views: replaceInViews(definition, collection.id, [field.id], ids), destructive: true,
        migration: { kind: "split", collection: collection.id, from: field.id, into: ids, separator: action.separator },
      };
    }
    case "toOptions": {
      const taken = new Set<string>();
      const options: Option[] = (context.distinct ?? []).filter(Boolean).slice(0, 60).map((name) => ({ id: optionId(name, taken), name: name.slice(0, 40) }));
      return {
        summary: `Turn ${field.name} into options`, collections: [patch(swap({ id: field.id, name: field.name, type: "select", options, why: field.why }))], views: [], destructive: true,
        migration: { kind: "text-to-select", collection: collection.id, field: field.id, options },
      };
    }
    case "toCollection": {
      if (field.type !== "select" && field.type !== "multi-select") throw new StructureError("Only options can become a collection");
      let id = `c_${slug(action.name)}`;
      for (let i = 2; definition.collections[id]; i++) id = `c_${slug(action.name)}_${i}`;
      const created: Collection = { id, name: action.name, title: "f_name", module: collection.module, fields: [{ id: "f_name", name: "Name", type: "text" }] };
      const records = (field.options ?? []).map((o, i) => ({ option: o.id, record: context.newRecordIds?.[i] ?? `r_${slug(o.name)}_${i}`, name: o.name }));
      return {
        summary: `Turn ${field.name} into the collection ${action.name}`,
        collections: [patch(swap({ id: field.id, name: field.name, type: "relation", to: id, why: field.why })), created], views: [], destructive: true,
        migration: { kind: "select-to-relation", collection: collection.id, field: field.id, to: id, title: "f_name", records },
      };
    }
  }
}

/** What a migration writes into one record. Old values stay where they were, hidden. */
export function migrateData(migration: Migration, data: Record<string, unknown>): Record<string, unknown> | null {
  switch (migration.kind) {
    case "split": {
      const text = toText(data[migration.from]).trim();
      if (!text) return null;
      const parts = migration.separator.trim() === "" ? text.split(/\s+/) : text.split(migration.separator).map((p) => p.trim());
      const n = migration.into.length;
      const out: Record<string, unknown> = {};
      migration.into.forEach((id, i) => { out[id] = i < n - 1 ? parts[i] ?? "" : parts.slice(n - 1).join(migration.separator.trim() === "" ? " " : migration.separator); });
      return out;
    }
    case "merge": {
      const text = migration.from.map((id) => toText(data[id]).trim()).filter(Boolean).join(migration.joiner);
      return text ? { [migration.into]: text } : null;
    }
    case "text-to-select": {
      const text = toText(data[migration.field]).trim().toLowerCase();
      const option = migration.options.find((o) => o.name.toLowerCase() === text || o.id === data[migration.field]);
      return option && option.id !== data[migration.field] ? { [migration.field]: option.id } : null;
    }
    case "select-to-relation": {
      const raw = data[migration.field];
      const ids = (Array.isArray(raw) ? raw : raw ? [raw] : []).map((o) => migration.records.find((r) => r.option === o)?.record).filter(Boolean);
      return ids.length ? { [migration.field]: ids } : null;
    }
    case "merge-collections": {
      const out: Record<string, unknown> = {};
      for (const [from, into] of Object.entries(migration.map)) if (data[from] !== undefined) out[into] = data[from];
      return out;
    }
  }
}

/** A good default for how a text field splits, read from its values. */
export function guessSeparator(values: string[]): string {
  const score = (sep: string) => values.filter((v) => v.includes(sep)).length;
  return [", ", ",", " - ", "/", ";", "|"].find((sep) => score(sep) > values.length / 2) ?? " ";
}
