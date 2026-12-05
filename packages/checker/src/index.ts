// The validator used by the app, the daemon and the gate. It fails closed: if it crashes, the change is rejected.
import { type Definition, loadDefinition } from "@egg/schema";
import "@egg/blocks/defs";
import { checkCollections, checkHatchlings, checkViews } from "./data.ts";
import { checkFocus } from "./focus.ts";
import { checkItemPages } from "./items.ts";
import { checkMapped } from "./map.ts";
import { checkMultiplicity } from "./multiplicity.ts";
import { checkNames } from "./names.ts";
import { checkPage } from "./pages.ts";
import { checkSites } from "./sites.ts";
import type { CheckError, CheckOptions, Report } from "./types.ts";

export type { CheckError, CheckOptions } from "./types.ts";
export { pageRows } from "./pages.ts";
export { itemOf, type ItemTitles, tidyList } from "./items.ts";
export { fillerIn, outsideVocabulary, words } from "./slop.ts";
export { checkComposition } from "./composed.ts";
export { siteGaps } from "./sites.ts";

export function checkDefinition(definition: Definition, opts: CheckOptions = { author: "hatchling" }): CheckError[] {
  const errors: CheckError[] = [];
  const report: Report = (file, path, rule, message, code = "VALIDATION_FAILED") => { errors.push({ code, file, path, rule, message }); };
  try {
    checkCollections(definition, report,opts);
    if (opts.author === "hatchling") { checkNames(definition, opts.base, report); checkMapped(definition, opts.base, report); checkMultiplicity(definition, opts.base, report); checkItemPages(definition, opts.base, opts.items, report); checkSites(definition, opts.base, report); }
    checkViews(definition, report);
    checkHatchlings(definition, report);
    checkFocus(definition, report);
    for (const page of Object.values(definition.pages)) checkPage(page, definition, report, opts);
    // Home is the room. A module has one overview, and a home page outside any module is from before that: one at most.
    const homes = new Map<string, string>();
    for (const p of Object.values(definition.pages).filter((x) => x.kind === "home").sort((a, b) => (a.id < b.id ? -1 : 1))) {
      const first = homes.get(p.module ?? "");
      if (first) report(`pages/${p.id}.json`, "/kind", "one-home", p.module ? `A module has one overview, and ${first} is already it` : `A workspace has one home page, and ${first} is already it`);
      else homes.set(p.module ?? "", p.id);
    }
  } catch (e) {
    errors.push({ code: "VALIDATION_FAILED", file: "", path: "/", rule: "checker-crashed", message: `The checker failed, so the change is rejected: ${(e as Error).message}` });
  }
  return errors;
}

/** Loads and checks a whole definition from its files. */
export function checkFiles(files: Record<string, string>, opts: CheckOptions = { author: "hatchling" }): { definition: Definition; errors: CheckError[] } {
  try {
    const { definition, issues } = loadDefinition(files);
    const errors: CheckError[] = issues.map((i) => ({ ...i }));
    // A file that failed its schema is missing from the definition, so references to it would only add noise.
    return { definition, errors: errors.length ? errors : checkDefinition(definition, opts) };
  } catch (e) {
    return { definition: loadDefinition({}).definition, errors: [{ code: "VALIDATION_FAILED", file: "", path: "/", rule: "checker-crashed", message: `The checker failed, so the change is rejected: ${(e as Error).message}` }] };
  }
}

export function formatErrors(errors: CheckError[], limit = 30): string {
  const lines = errors.slice(0, limit).map((e) => `${e.file}${e.path} [${e.rule}] ${e.message}`);
  if (errors.length > limit) lines.push(`…and ${errors.length - limit} more`);
  return lines.join("\n");
}

export { mappingProblems } from "./personal.ts";
