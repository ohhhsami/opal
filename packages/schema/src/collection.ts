// The definition of a collection: which fields exist. Records are stored apart, keyed by field id.
import { z } from "zod";
import { CollectionId, FieldId, OptionId } from "./ids.ts";

export const FIELD_TYPES = [
  "text", "number", "money", "date", "date-range", "select", "multi-select", "checkbox", "rating",
  "progress", "person", "url", "email", "phone", "file", "image", "relation", "formula",
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const Option = z.strictObject({
  id: OptionId,
  name: z.string().min(1).max(40),
  tone: z.enum(["neutral", "blue", "green", "amber", "red", "violet"]).optional(),
});
export type Option = z.infer<typeof Option>;

export const Field = z.strictObject({
  id: FieldId,
  name: z.string().min(1).max(40),
  type: z.enum(FIELD_TYPES),
  options: z.array(Option).optional(),
  currency: z.string().length(3).optional(),
  to: CollectionId.optional(),
  formula: z.string().max(400).optional(),
  max: z.number().optional(),
  /** One line on why this field exists. Never drawn; read out when the user points and asks. */
  why: z.string().max(200).optional(),
  /** Set when removed: the values stay in the records, hidden. */
  hidden: z.boolean().optional(),
});
export type Field = z.infer<typeof Field>;

export const Collection = z.strictObject({
  id: CollectionId,
  name: z.string().min(1).max(40),
  icon: z.string().max(32).optional(),
  title: FieldId,
  module: z.string().max(40).optional(),
  fields: z.array(Field).min(1),
  why: z.string().max(200).optional(),
});
export type Collection = z.infer<typeof Collection>;

export const NUMERIC: FieldType[] = ["number", "money", "rating", "progress"];
export const TEXTUAL: FieldType[] = ["text", "url", "email", "phone", "person"];
export const DATED: FieldType[] = ["date", "date-range"];
export const GROUPABLE: FieldType[] = ["select", "relation", "person", "checkbox", "multi-select"];

export function fieldOf(collection: Collection, fieldId: string): Field | undefined {
  return collection.fields.find((f) => f.id === fieldId);
}

export function visibleFields(collection: Collection): Field[] {
  return collection.fields.filter((f) => !f.hidden);
}
