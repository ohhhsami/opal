// The four parts of a helper's charter, as its brief says them (plan/56-helper-charter.md). Each part is the owner's
// own text, or its kind's until they write one. What the app holds it to, row by row, follows the access text.
import { ACCESS_ROW_IDS, ACCESS_ROWS, SHARED_APP_ROWS, type AccessLevel, charterOf, type Hatchling } from "@egg/schema";

const held = (levels: Record<string, AccessLevel>, level: AccessLevel): string =>
  ACCESS_ROW_IDS.filter((r) => levels[r] === level).map((r) => ACCESS_ROWS[r].label.toLowerCase()).join(", ");

/** The charter section of a brief. `reach` is what the scope already says: where it reads, writes and edits. */
export function charterBrief(h: Hatchling, reach: string): string {
  const c = charterOf(h);
  const responsibility = h.kind === "first"
    ? `${c.responsibility} What each helper is handed is beside its name in the list of helpers.`
    : `${c.responsibility} Work outside this belongs to another helper: say so in a sentence and leave it to Opal.`;
  const ask = held(c.levels, "ask"), never = held(c.levels, "never");
  const shared = SHARED_APP_ROWS.filter(r => c.levels[r] === "do").map(r => ACCESS_ROWS[r].label.toLowerCase());
  const access = [
    c.access,
    reach,
    shared.length && `Eligible cloud helpers can ${shared.join(" and ")} within their scope without asking again. Changes have separate permissions.`,
    ask && `The app asks the user first for: ${ask}. Such a change becomes a card they answer; spending or moving real money waits for their yes with ask_user.`,
    never && `The app refuses: ${never}. If the work needs it, tell the user.`,
    "When the user tells you not to ask about something any more, or to ask again, call asking.",
  ].filter(Boolean).join(" ");
  return [
    "## Your charter",
    `Responsibility. ${responsibility}`,
    `Access. ${access}`,
    `Outcome. ${c.outcome} Files go through the file tool, records through ops.`,
    `Initiative. ${c.proactive} Offer with the offer tool; to push back, ask with ask_user, their way as one of the options. Their answer decides. Writing it only in your notes is not enough.`,
  ].join("\n\n");
}
