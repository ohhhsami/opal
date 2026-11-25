// What can be told about a card while the agent is still writing it. A tool call's input arrives as pieces of
// JSON, and a card takes seconds to write. Its kind, title and topic are usually the first things written, so
// the page can show the right placeholder in the right section long before the card itself exists.

export type CardHint = { kind?: string; title?: string; topic?: string };

const read = (json: string, key: string, max = 60): string | undefined => {
  // Only a string that has been closed counts: half a title would flicker as it grew.
  const m = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(json);
  if (!m) return undefined;
  try { return (JSON.parse(`"${m[1]}"`) as string).slice(0, max); } catch { return undefined; }
};

/** A string that may not be closed yet: as much of it as has been written. */
const readOpen = (json: string, key: string, max: number): string | undefined => {
  const m = new RegExp(`"${key}"\\s*:\\s*"`).exec(json);
  if (!m) return undefined;
  const start = m.index + m[0].length;
  let i = start;
  while (i < json.length && json[i] !== '"') i += json[i] === "\\" ? 2 : 1;
  // An escape cut in the middle is left for next time.
  let raw = json.slice(start, Math.min(i, json.length));
  if (i > json.length) raw = raw.slice(0, -1);
  raw = raw.replace(/\\u[0-9a-fA-F]{0,3}$/, "");
  try { return (JSON.parse(`"${raw}"`) as string).slice(0, max); } catch { return undefined; }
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

/** What can be told about a file while the agent is still writing it: which one, and its text so far. */
export type FileHint = { path: string; text?: string };

/** The tools that change a file. */
export const isWriteTool = (name: string): boolean => /^(Write|Edit|MultiEdit)$/.test(name);

const SHOWN = /(?:^|\/)((?:pages|collections|views)\/[\w-]+\.json)$/;

/**
 * The hint in a half-written file write. Only pages, collections and views are told of: they are what can be
 * shown. The path is given as its place in the definition, never as where the working folder is.
 */
export function fileHint(partialJson: string, name: string): FileHint | null {
  const path = SHOWN.exec(read(partialJson, "file_path", 400) ?? "")?.[1];
  if (!path) return null;
  const text = name === "Write" ? readOpen(partialJson, "content", 24_000) : undefined;
  return text ? { path, text } : { path };
}
