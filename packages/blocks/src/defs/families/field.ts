import { defineBlock } from "../define.ts";
import { bound, text } from "../props.ts";

// One block per field type. Each shows a single value of the record in context, bound to /record/<field id>.
// A field at rest is plain text. It has one label and no helper text.
const FIELDS: [name: string, type: string, oneLine: string][] = [
  ["TextField", "text", "A line of text"], ["NumberField", "number", "A number"], ["MoneyField", "money", "An amount of money"],
  ["DateField", "date", "A date, picked from a calendar"], ["DateRangeField", "date-range", "A start and end date"],
  ["SelectField", "select", "One option from a fixed list"], ["MultiSelectField", "multi-select", "Several options from a fixed list"],
  ["CheckboxField", "checkbox", "Yes or no"], ["RatingField", "rating", "A rating in stars"], ["ProgressField", "progress", "A percentage shown as a bar"],
  ["PersonField", "person", "A person, picked from those already named"], ["UrlField", "url", "A link"], ["EmailField", "email", "An email address"],
  ["PhoneField", "phone", "A phone number"], ["FileField", "file", "Attached files"], ["ImageField", "image", "Attached images"],
  ["RelationField", "relation", "Links to records in another collection"], ["FormulaField", "formula", "A value computed from other fields"],
];

export const FIELD_BLOCK: Record<string, string> = Object.fromEntries(FIELDS.map(([name, type]) => [type, name]));

for (const [name, type, oneLine] of FIELDS) {
  defineBlock({
    name, family: "field", oneLine, useWhen: `Showing one ${type} value of the record in context, e.g. value {"@path":"/record/f_x"}`,
    notFor: "Several fields at once (use PropertyList or RecordPage)",
    props: { value: bound("record"), label: text({ role: "label" }).optional() }, editable: ["label"], rows: type === "image" ? 4 : 1,
  });
}
