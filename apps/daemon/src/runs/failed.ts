// What a hatchling says when its run fails: the reason in a few words when it is one the owner can act on (E16).

/** A limit on the owner's agent subscription: it says when it resets. */
const LIMIT = /hit your (?:[\w.-]+ )?limit(?:[^·]*·\s*resets ([^.(]+?)(?:\s*\(|\.|$))?/i;

export function failedLine(error: string | undefined): string {
  const e = error ?? "";
  const limit = LIMIT.exec(e);
  if (limit) return limit[1] ? `My agent's usage limit is reached until ${limit[1].trim()}. Switch the agent or model in Settings.` : "My agent's usage limit is reached. Switch the agent or model in Settings.";
  if (/not (?:signed|logged) in|authenticat|invalid api key|401/i.test(e)) return "My agent is signed out. Sign in again in Settings.";
  return "Something went wrong on my side.";
}
