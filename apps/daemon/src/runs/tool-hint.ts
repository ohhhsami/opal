// What can be told about a card while the agent is still writing it. A tool call's input arrives as pieces of
// JSON, and a card takes seconds to write. Its kind, title and topic are usually the first things written, so
// the page can show the right placeholder in the right section long before the card itself exists.

export type CardHint = { kind?: string; title?: string; topic?: string };

const read = (json: string, key: string): string | undefined => {
  // Only a string that has been closed counts: half a title would flicker as it grew.
  const m = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(json);
  if (!m) return undefined;
  try { return (JSON.parse(`"${m[1]}"`) as string).slice(0, 60); } catch { return undefined; }
};

/** The hint in what has been written so far. Empty when nothing useful is there yet. */
export function cardHint(partialJson: string): CardHint {
  const hint: CardHint = {};
  const kind = read(partialJson, "kind"), title = read(partialJson, "title"), topic = read(partialJson, "topic");
  if (kind) hint.kind = kind;
  if (title) hint.title = title;
  if (topic) hint.topic = topic;
  return hint;
}

/** The tool that draws a card, under whatever prefix the agent knows it by. */
export const isCardTool = (name: string): boolean => name === "card" || name.endsWith("__card");
