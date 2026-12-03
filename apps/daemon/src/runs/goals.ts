// A goal: a request kept at, another way each try, until it is reached or the owner drops it
// (plan/26-several-at-once.md). The owner asked not to have to keep telling a hatchling to find a way (2026-11-30).
// When there is no way, the hatchling gives the ways that come closest, and the owner picks one as the new goal.

/**
 * One try that ended not done: how it ended and what it said. `owner`: here the owner asked to keep at it, `was` the
 * goal they rewrote, `answer` what they answered to what the try asked them.
 */
export type Try = { end: string; said: string; owner?: true; was?: string; answer?: string };
const since = (tries: Try[]) => tries.slice(tries.findLastIndex((t) => t.owner) + 1);

/** The same ending, saying the same, this many tries running is no progress: the goal waits for the owner. */
export const SAME_ENDS = 3;
const MAX_WAIT_MS = 60_000;

export const GOAL_NOTE = { stuck: "Same result three times", pick: "Pick another way", none: "Could not find a way" };

/** How long before the next try. Tries that failed outright wait longer each time, up to a minute. */
export function waitBefore(tries: Try[]): number {
  let failed = 0;
  for (let i = tries.length - 1; i >= 0 && tries[i]!.end === "failed" && !tries[i]!.owner; i--) failed++;
  return failed ? Math.min(MAX_WAIT_MS, 2000 * 2 ** (failed - 1)) : 1500;
}

/** Whether the last tries since the owner last asked all ended the same way, saying the same. */
export function stuck(tries: Try[]): boolean {
  const last = since(tries).slice(-SAME_ENDS);
  return last.length === SAME_ENDS && last.every((t) => t.end === last[0]!.end && t.said.trim() === last[0]!.said.trim());
}

/** What a try at a goal is told, with every try before it and each time the owner asked to keep at it. */
export function goalNote(tries: Try[]): string {
  let n = 0;
  const before = tries.map((t) => (t.owner
    ? t.answer ? `- Then the user answered what you asked: "${t.answer}". Go on with that.`
      : `- Then the user asked you to keep at it${t.was ? `, and changed the goal. It was: "${t.was}". Work toward the new one` : ""}.`
    : `- Try ${++n}: ${t.end}${t.said.trim() ? `, saying: "${t.said.trim()}"` : ""}`)).join("\n");
  return [
    `This is a goal the user set: keep at it until it is reached. This is try ${n + 1}.`,
    tries.length ? `Earlier tries, and how they ended:\n${before}` : "",
    "The goal is the user's yes: do not stop to ask for a go-ahead, a confirmation or a choice you can make yourself. Pick the best and do it. Ask only for what only the user can give: money, a sign-in or key, sending something to another person, or deleting their data, in one short question.",
    "Never repeat a way that did not work. Find another: another tool, another source, another approach, or build what is missing. Do not stop to say you could not: try the next way yourself, and call other_work to see what earlier tries left.",
    "Only when several really different ways have failed and none can reach it, call alternatives with at least three ways that come closest, each one short line, then end with one short sentence. When the goal is reached, say so in one short sentence.",
  ].filter(Boolean).join("\n\n");
}

const SLASH = /^\s*\/goal\b[\s:,-]*/i;
const SAYS_GOAL = [
  /^\s*goal\s*[:,-]/i,
  /\b(?:my|our|new) goal (?:is|here is)\b/i,
  /\b(?:set|make|add|treat)(?: (?:this|that|it))?(?: as| into)? (?:a|my|the) goal\b/i,
  /\b(?:keep (?:at it|trying|going|working(?: on it)?)|(?:don'?t|do not|never) (?:stop|give up)) until\b/i,
];

/**
 * Whether a turn sets a goal by its words: `/goal` typed at its start, or said in so many words ("my goal is",
 * "make it a goal", "keep at it until"). The slash is taken off; spoken words stay as they were said.
 */
export function goalInWords(text: string): { goal: boolean; text: string } {
  if (SLASH.test(text)) return { goal: true, text: text.replace(SLASH, "") };
  return { goal: SAYS_GOAL.some((r) => r.test(text)), text };
}
