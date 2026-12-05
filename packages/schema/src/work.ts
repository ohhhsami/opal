// Persist the requested result when work opens, so a later run cannot redefine success.
export const expectsMarkdown = (task: string) => /\bmarkdown\b|\.md\b/i.test(task) && !/^\s*(what is|how (?:do|can) I|explain)\b/i.test(task);
export type ExpectedResult = "markdown" | "file" | "publication" | "change" | "answer";
export function expectedResult(text: string): ExpectedResult {
  if (expectsMarkdown(text)) return "markdown";
  if (/^\s*(how (do|can|would)|what (is|does)|explain|why)\b/i.test(text)) return "answer";
  if (/\b(publish|republish|put .+ online)\b/i.test(text)) return "publication";
  if (/\b(save|deliver|attach|create|export)\b.*\b(file|pdf|spreadsheet|document)\b/i.test(text)) return "file";
  if (/(?:^\s*|\b(?:please|can you|could you|would you|you to|and|then)\s+)(?:remove|rename|move)\b/i.test(text)) return "change";
  if (/\b(save|update|delete|edit|build|write to)\b/i.test(text)) return "change";
  return "answer";
}
