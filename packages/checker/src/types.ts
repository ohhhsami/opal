import type { Definition } from "@egg/schema";

/** A2UI's standard error codes, plus the rule that fired and the exact path, so a hatchling can fix it in one turn. */
export type CheckError = {
  code: "VALIDATION_FAILED" | "UNALLOWED_PARENT" | "UNALLOWED_CHILD" | "INTEGRITY_ERROR" | "UNKNOWN_FUNCTION" | "INVALID_FUNCTION_CALL";
  file: string;
  path: string;
  rule: string;
  message: string;
};

export type CheckOptions = {
  /** The definition before this change. Text that was already there is the user's and is not judged. */
  base?: Definition;
  sourceRead?: string[];
  /** Anti-slop rules apply to what a hatchling writes. The user's own words are never blocked. */
  author: "user" | "hatchling";
  /** Record titles by collection, so a page named after one item is caught. The daemon reads them; tests pass them. */
  items?: Record<string, string[]>;
  /** A delivered record's design: its text is content, and only an action has to fit its panel. */
  delivered?: "document" | "presentation" | "action";
};

export type Report = (file: string, path: string, rule: string, message: string, code?: CheckError["code"]) => void;
