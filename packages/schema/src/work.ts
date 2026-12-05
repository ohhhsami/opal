// Persist the requested result when work opens, so a later run cannot redefine success.
export const expectsMarkdown = (task: string) => /\bmarkdown\b|\.md\b/i.test(task) && !/^\s*(what is|how (?:do|can) I|explain)\b/i.test(task);
export type ExpectedResult = "markdown" | "file" | "publication" | "change" | "answer";
/** Status nouns and explicit prohibitions are constraints, not requested changes. */
export function actionWords(text: string): string {
  return text.replace(/\b(?:an?|any|no|the|status|progress)\s+update\b/gi, "status")
    .replace(/\b(?:do not|don['’]t|never)\s+(?:save|publish|republish|update|change|create|build|send|delete|schedule|attach|upload|write to|edit|move|remove|rename|export)\b/gi, "");
}
export function expectedResult(text: string): ExpectedResult {
  text = actionWords(text);
  if (expectsMarkdown(text)) return "markdown";
  if (/^\s*(how (do|can|would)|what (is|does)|explain|why)\b/i.test(text)) return "answer";
  if (/\b(publish|republish|put .+ online)\b/i.test(text)) return "publication";
  if (/\b(save|deliver|attach|create|export)\b.*\b(file|pdf|spreadsheet|document)\b/i.test(text)) return "file";
  if (/(?:^\s*|\b(?:please|can you|could you|would you|you to|and|then)\s+)(?:remove|rename|move)\b/i.test(text)) return "change";
  if (/\b(save|update|delete|edit|build|write to)\b/i.test(text)) return "change";
  return "answer";
}
