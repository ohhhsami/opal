// The app reads a helper's access text into what it holds the helper to (plan/56-helper-charter.md): one judge
// question per row of the access table. A row the text does not speak to, or speaks to unclearly, keeps its kind's level.
import { ACCESS_ROW_IDS, ACCESS_ROWS, type AccessLevel, type AccessRow, type JudgeQuestion } from "@egg/schema";
import type { Judge } from "../judges/index.ts";

const SURE = 0.6;
const CHOICES = [
  { value: "do", description: "It may do this on its own, without asking." },
  { value: "ask", description: "It must ask the user before each one." },
  { value: "never", description: "It must not do this at all." },
  { value: "unsaid", description: "The text does not say, or says it unclearly." },
];

/** What the access text says for each row, or null when the judge is off or failed. */
export async function readAccess(judge: Judge, text: string): Promise<Partial<Record<AccessRow, AccessLevel>> | null> {
  const questions: JudgeQuestion[] = ACCESS_ROW_IDS.map((r) => ({
    type: "choice", name: r, choices: CHOICES.filter(c => c.value === "unsaid" || ACCESS_ROWS[r].levels.some(level => level === c.value)),
    instructions: `These are the owner's instructions for what an assistant may do. What do they say about: ${ACCESS_ROWS[r].label.toLowerCase()}?`,
  }));
  const answers = await judge(`Instructions:\n${text}`, questions).catch(() => null);
  if (!answers) return null;
  const read: Partial<Record<AccessRow, AccessLevel>> = {};
  for (const a of answers) {
    if (a.type !== "choice" || a.confidence < SURE || !["do", "ask", "never"].includes(a.choice)) continue;
    read[a.name as AccessRow] = a.choice as AccessLevel;
  }
  return read;
}
