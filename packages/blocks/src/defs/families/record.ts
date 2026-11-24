import { defineBlock } from "../define.ts";
import { bool, bound, collectionRef, fieldRefs } from "../props.ts";

defineBlock({ name: "RecordPage", family: "record", oneLine: "A whole record: its title, its fields, then its body", useWhen: "The root content of a page of kind record", notFor: "Lists of records",
  props: { collection: collectionRef(), fields: fieldRefs({ max: 24 }).optional(), body: bool().optional() }, editable: [], rows: 14 });

defineBlock({ name: "RecordPeek", family: "record", oneLine: "A compact look at one record", useWhen: "Showing one particular record beside other content", props: { collection: collectionRef(), record: bound("string"), fields: fieldRefs({ max: 6 }).optional() }, editable: [],
  rows: (p) => 2 + ((p.fields as unknown[])?.length ?? 4) });

defineBlock({ name: "PropertyList", family: "record", oneLine: "Several fields of the record in context, as label and value pairs", useWhen: "Laying out a record's fields yourself", props: { collection: collectionRef(), fields: fieldRefs({ max: 8 }) }, editable: [],
  rows: (p) => (p.fields as unknown[]).length });
