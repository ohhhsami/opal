import { defineBlock } from "../define.ts";
import { bool, bound, collectionRef, fieldRef, fieldRefs, oneOf } from "../props.ts";

defineBlock({ name: "RecordPage", family: "record", oneLine: "A whole record: its title, its fields, then its body", useWhen: "The root content of a page of kind record", notFor: "Lists of records",
  props: { collection: collectionRef(), fields: fieldRefs({ max: 24 }).optional(), body: bool().optional() }, editable: [], rows: 14 });

defineBlock({ name: "RecordPeek", family: "record", oneLine: "A compact look at one record", useWhen: "Showing one particular record beside other content", props: { collection: collectionRef(), record: bound("string"), fields: fieldRefs({ max: 6 }).optional() }, editable: [],
  rows: (p) => 2 + ((p.fields as unknown[])?.length ?? 4) });

defineBlock({ name: "PropertyList", family: "record", oneLine: "Several fields of the record in context, as label and value pairs, in 1 to 3 columns", useWhen: "Laying out a record's fields yourself", props: { collection: collectionRef(), fields: fieldRefs({ max: 12 }), columns: oneOf(["1", "2", "3"]).optional() }, editable: [],
  rows: (p) => Math.ceil((p.fields as unknown[]).length / Number(p.columns ?? 1)) });

defineBlock({ name: "LinkedTable", family: "record", oneLine: "The records of another collection linked to the record in context, as a table edited in place with a line to add one",
  useWhen: "A record page showing what belongs to it: a trip's bookings, an order's lines. field is the relation that joins them, on either collection", notFor: "All records of a collection (use CollectionView)",
  props: { collection: collectionRef(), field: fieldRef({ types: ["relation"] }), fields: fieldRefs({ max: 5 }).optional(), size: oneOf(["small", "medium", "large"]).optional() }, editable: [],
  rows: (p) => ({ small: 5, medium: 8, large: 12 })[(p.size as "small") ?? "medium"] });

defineBlock({ name: "StatusPath", family: "record", oneLine: "A select field of the record drawn as the line of its options. Pressing one moves the record there",
  useWhen: "The top of a record that moves through states: an order, an application", notFor: "Options with no order (use the field itself)",
  props: { field: fieldRef({ types: ["select"] }) }, editable: [], rows: 1 });
