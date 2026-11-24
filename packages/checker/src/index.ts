// The validator used by the app, the daemon and the gate. It fails closed: if it crashes, the change is rejected.
import { type Definition, loadDefinition } from "@egg/schema";
import "@egg/blocks/defs";
import { checkCollections, checkHatchlings, checkViews } from "./data.ts";
import { checkNames } from "./names.ts";
import { checkPage } from "./pages.ts";
import type { CheckError, CheckOptions, Report } from "./types.ts";

export type { CheckError, CheckOptions } from "./types.ts";
export { pageRows } from "./pages.ts";
export { fillerIn, outsideVocabulary, words } from "./slop.ts";

export function checkDefinition(definition: Definition, opts: CheckOptions = { author: "hatchling" }): CheckError[] {
  const errors: CheckError[] = [];
  const report: Report = (file, path, rule, message, code = "VALIDATION_FAILED") => { errors.push({ code, file, path, rule, message }); };
  try {
    checkCollections(definition, report);
    if (opts.author === "hatchling") checkNames(definition, opts.base, report);
    checkViews(definition, report);
    checkHatchlings(definition, report);
    for (const page of Object.values(definition.pages)) checkPage(page, definition, report, opts);
    const homes = Object.values(definition.pages).filter((p) => p.kind === "home" && !p.module);
    if (homes.length > 1) report(`pages/${homes[1]!.id}.json`, "/kind", "one-home", `An egg has one home page, and ${homes[0]!.id} is already it`);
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
