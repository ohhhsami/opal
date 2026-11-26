import { defineBlock } from "../define.ts";
import { action } from "../actions.ts";
import { bool, collectionRef, fieldRef, fieldRefs, items, oneOf, text, viewRef } from "../props.ts";

defineBlock({ name: "QuickAdd", family: "input", oneLine: "One line that creates a record. The typed or spoken line is sorted into fields", useWhen: "The main way to add records. Put one on every page that lists a collection", notFor: "Editing existing records",
  props: { collection: collectionRef(), fields: fieldRefs({ max: 6 }).optional(), placeholder: text({ role: "placeholder" }).optional() }, editable: ["placeholder"], rows: 2 });

defineBlock({ name: "Form", family: "input", oneLine: "Up to five fields and a submit button that creates a record", useWhen: "Input that needs a human for each field", notFor: "More than five fields (use StepFlow). Simple adds (use QuickAdd)",
  props: { collection: collectionRef(), fields: fieldRefs({ max: 5 }), more: fieldRefs({ max: 12 }).optional(), submit: text({ role: "button" }).optional() }, editable: ["submit"], tags: ["form-step"],
  rows: (p) => (p.fields as unknown[]).length + 2 });

defineBlock({ name: "StepFlow", family: "input", oneLine: "A form split into steps of up to five fields", useWhen: "Input with more than five fields, or that has a natural order",
  props: { collection: collectionRef(), steps: items({ label: text({ maxWords: 3 }), fields: fieldRefs({ max: 5 }) }, { min: 2, max: 6 }), submit: text({ role: "button" }).optional() }, editable: ["submit"],
  rows: (p) => 3 + Math.max(...(p.steps as { fields: unknown[] }[]).map((s) => s.fields.length)) });

defineBlock({ name: "FilterBar", family: "input", oneLine: "A search box and one filter chip per chosen field over a view. One select field of five options or fewer becomes a segmented scope", useWhen: "A long view the user narrows often", props: { view: viewRef(), fields: fieldRefs({ max: 4 }), search: bool().optional() }, editable: [], rows: 1 });

defineBlock({ name: "BulkEdit", family: "input", oneLine: "Set one field on every record a view shows", useWhen: "The user regularly changes many records at once", props: { view: viewRef(), field: fieldRef() }, editable: [], rows: 1 });

defineBlock({ name: "Button", family: "input", oneLine: "A button that runs one function from the catalogue", useWhen: "An action the user takes on purpose: open a page, create a record, run a hatchling", notFor: "Navigation between pages (use LinkCard)",
  props: { label: text({ role: "button" }), action: action(), tone: oneOf(["plain", "accent"]).optional() }, editable: ["label"], rows: 1 });
