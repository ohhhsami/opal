// The Egg catalogue. Importing this file registers every block.
import "./families/text.ts";
import "./families/field.ts";
import "./families/collection.ts";
import "./families/summary.ts";
import "./families/record.ts";
import "./families/input.ts";
import "./families/layout.ts";
import "./families/rest.ts";
import "./families/delivered.ts";

export * from "./define.ts";
export * from "./props.ts";
export * from "./actions.ts";
export * from "./icons.ts";
export * from "./catalogue.ts";
export * from "./places.ts";
export { VIEW_ROWS } from "./families/collection.ts";
export { FIELD_BLOCK } from "./families/field.ts";

/** Row budgets by page kind. A page fits its panel; overflow becomes tabs or steps. */
export const ROW_BUDGET: Record<string, number> = { page: 22, home: 22, sheet: 22, deck: 22, folder: 22, record: 22 };
export const ROW_PX = 30;
