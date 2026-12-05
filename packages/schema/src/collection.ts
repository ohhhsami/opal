// The definition of a collection: which fields exist. Records are stored apart, keyed by field id.
import { z } from "zod";
import { PersonalMapping } from "./personal.ts";
import { CollectionId, FieldId, OptionId } from "./ids.ts";

export const FIELD_TYPES = [
  "text", "number", "money", "date", "date-range", "select", "multi-select", "checkbox", "rating",
  "progress", "person", "url", "email", "phone", "file", "image", "relation", "formula",
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

/** How a field is entered. Unset, Egg picks by type and place. It never changes what is stored. */
export const FIELD_INPUTS = ["menu", "segmented", "radio", "chips", "stepper", "slider", "switch", "long"] as const;
export type FieldInput = (typeof FIELD_INPUTS)[number];
/** Which inputs suit which type. */
export const INPUTS_FOR: Partial<Record<FieldType, readonly FieldInput[]>> = {
  select: ["menu", "segmented", "radio"], "multi-select": ["menu", "chips"], number: ["stepper", "slider"], money: ["stepper", "slider"],
  progress: ["stepper", "slider"], checkbox: ["switch"], text: ["long"],
};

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
  /** A few letters drawn after a number: "kg", "cm", "%". */
  unit: z.string().min(1).max(8).optional(),
  /** How many places a number shows. */
  decimals: z.number().int().min(0).max(6).optional(),
  input: z.enum(FIELD_INPUTS).optional(),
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
  personal: z.strictObject({ version: z.literal(1), mappings: z.array(PersonalMapping).max(24) }).optional(),
  why: z.string().max(200).optional(),
  /** Records a hatchling delivers here (readings, research, briefs) are designed in this format. See composed.ts. */
  present: z.enum(["document", "presentation", "action"]).optional(),
});
export type Collection = z.infer<typeof Collection>;

export const NUMERIC: FieldType[] = ["number", "money", "rating", "progress"];
export const TEXTUAL: FieldType[] = ["text", "url", "email", "phone", "person"];
export const DATED: FieldType[] = ["date", "date-range"];
export const GROUPABLE: FieldType[] = ["select", "relation", "person", "checkbox", "multi-select"];
export const CHART_GROUPABLE: FieldType[] = [...GROUPABLE, "date", ...NUMERIC, "text", "formula"];

export function fieldOf(collection: Collection, fieldId: string): Field | undefined {
  return collection.fields.find((f) => f.id === fieldId);
}

export function visibleFields(collection: Collection): Field[] {
  return collection.fields.filter((f) => !f.hidden);
}
