// A delivered record's design is checked like a page: Egg's blocks only, typed props, word budgets, no filler.
// Its text is content, so text blocks may hold it. A document and a presentation flow, so only an action must fit.
import { Composition, type Collection, type Definition, type Page } from "@egg/schema";
import { checkPage } from "./pages.ts";
import type { CheckError, Report } from "./types.ts";

export function checkComposition(body: unknown, collection: Collection, def: Definition): CheckError[] {
  const errors: CheckError[] = [];
  const file = `record body (${collection.name})`;
  const report: Report = (f, path, rule, message, code = "VALIDATION_FAILED") => { errors.push({ code, file: f.startsWith("pages/") ? file : f, path, rule, message }); };
  const parsed = Composition.safeParse(body);
  if (!parsed.success) {
    report(file, "/", "design-shape", `A design is {"format":"document"|"presentation"|"action","components":[…]}: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
    return errors;
  }
  const design = parsed.data;
  try {
    const page = { id: "p_design", title: collection.name, kind: "record", collection: collection.id, data: {}, components: design.components } as unknown as Page;
    checkPage(page, def, report, { author: "hatchling", delivered: design.format });
    const byId = new Map(design.components.map((c) => [c.id, c]));
    const rootKids = (byId.get("root")?.children as string[] | undefined) ?? [];
    const decks = design.components.filter((c) => c.component === "Deck");
    if (design.format === "presentation" && (rootKids.length !== 1 || byId.get(rootKids[0]!)?.component !== "Deck")) {
      report(file, "/components", "presentation-shape", "A presentation is a Page holding one Deck of Slides: one finding or one step per Slide, at most four blocks each");
    }
    if (design.format !== "presentation" && decks.length) report(file, "/components", "presentation-shape", `A Deck belongs in a presentation, not a ${design.format}`);
  } catch (e) {
    errors.push({ code: "VALIDATION_FAILED", file, path: "/", rule: "checker-crashed", message: `The checker failed, so the design is rejected: ${(e as Error).message}` });
  }
  return errors;
}
