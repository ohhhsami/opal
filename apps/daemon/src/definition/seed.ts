// What a new egg starts with: one workspace, one hatchling, and the base house rules.
import { EGG_CATALOG_ID, FIRST_HATCHLING, serialise } from "@egg/schema";

export const BASE_RULES = `# House rules

Opal and helpers read these at the start of every run.

## Base

- Build the smallest thing that serves the ask. Record what you left out.
- Labels and data only. Never explain the interface on the interface.
- Never delete a record when archiving or hiding would do.
- Ask at most one question at a time, with options.

## Yours

`;

export function seedFiles(name: string): Record<string, string> {
  return {
    "egg.json": serialise({ name, format: 1, catalog: EGG_CATALOG_ID, theme: { accent: "blue", mode: "auto", density: "cosy", type: "sans" }, modules: [] }),
    "RULES.md": BASE_RULES,
    "hatchlings/h_first.json": serialise(FIRST_HATCHLING),
    "hatchlings/h_first.notes.md": "",
    ".gitignore": "*.tmp\n.DS_Store\n",
  };
}
