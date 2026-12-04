import { DECISION_APIS, type DecisionInput, type DecisionStatus } from "@egg/schema";
import type { Keys } from "../config.ts";
import { HttpError } from "../http/router.ts";
import { noJudge, openaiJudge, type JudgeUsage } from "./index.ts";
import { systemOneJudge } from "./system-one.ts";

export function decisionStatus(keys: Keys): DecisionStatus {
  return {
    provider: keys.decisionProvider ?? "openai", accountId: keys.clefAccountId ?? "",
    saved: { openai: !!(keys.judge || keys.openai), clef: !!(keys.clefAccountId && keys.clefToken), jev: !!keys.jevKey },
  };
}

// Validate the entire change before writing it. A blank key keeps that provider's saved credential.
export function decisionKeys(input: DecisionInput, keys: Keys): Keys {
  if (!input || !Object.hasOwn(DECISION_APIS, input.provider)) throw new HttpError(400, "Choose a decision API");
  if (input.key !== undefined && typeof input.key !== "string") throw new HttpError(400, "Enter an API key");
  const key = input.key?.trim();
  const patch: Keys = { decisionProvider: input.provider };
  if (input.provider === "clef") {
    const id = input.accountId ?? keys.clefAccountId;
    const account = typeof id === "string" ? id.trim() : "";
    if (!account || !/^[a-f\d]{32}$/i.test(account)) throw new HttpError(400, "Enter the 32-character Cloudflare account ID");
    if (!key && !keys.clefToken) throw new HttpError(400, "Enter a Workers AI API token");
    patch.clefAccountId = account;
    if (key) patch.clefToken = key;
  } else if (input.provider === "jev") {
    if (!key && !keys.jevKey) throw new HttpError(400, "Enter a TypeSafe API key");
    if (key) patch.jevKey = key;
  } else if (key) patch.judge = key;
  return patch;
}

export function configuredJudge(keys: Keys, openaiModel: string, onUsage: (u: JudgeUsage) => void, fetcher: typeof fetch) {
  switch (keys.decisionProvider ?? "openai") {
    case "clef": return keys.clefToken && keys.clefAccountId
      ? systemOneJudge("clef", keys.clefToken, keys.clefAccountId, onUsage, fetcher) : noJudge;
    case "jev": return keys.jevKey ? systemOneJudge("jev", keys.jevKey, "", onUsage, fetcher) : noJudge;
    case "openai": {
      const key = keys.judge || keys.openai;
      return key ? openaiJudge(key, openaiModel, onUsage, fetcher) : noJudge;
    }
    default: return noJudge;
  }
}
