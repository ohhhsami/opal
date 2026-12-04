import type { JudgeQuestion, JudgeAnswer } from "@egg/schema";
import type { Judge, JudgeUsage } from "./index.ts";

function question(q: JudgeQuestion) {
  const { instructions } = q;
  if (q.type === "yesno") return { type: "noul", instructions };
  const criteria = q.type === "choice" ? Object.fromEntries(q.choices.map((c) => [c.value, c.description]))
    : q.levels.map((l) => l.label + ": " + l.description);
  return { type: q.type, instructions, criteria };
}

type Answer = { type?: string; noul?: number; choice?: string; confidence?: number; score?: number };
const inRange = (n: unknown, max = 1): n is number => typeof n === "number" && n >= 0 && n <= max;

function answer(q: JudgeQuestion, a?: Answer): JudgeAnswer[] {
  const { name } = q;
  if (q.type === "yesno" && a?.type === "noul" && inRange(a.noul)) return [{ name, type: "yesno", probability: a.noul }];
  if (!a || !inRange(a.confidence)) return [];
  if (q.type === "choice" && a.type === "choice" && typeof a.choice === "string" && q.choices.some(c => c.value === a.choice))
    return [{ name, type: "choice", choice: a.choice, confidence: a.confidence }];
  if (q.type === "score" && a.type === "score" && inRange(a.score, q.levels.length - 1))
    return [{ name, type: "score", score: a.score / Math.max(1, q.levels.length - 1), confidence: a.confidence }];
  return [];
}

export function systemOneJudge(provider: "clef" | "jev", key: string, account: string, onUsage: (u: JudgeUsage) => void, fetcher: typeof fetch): Judge {
  const model = provider === "clef" ? "clef" : "jev-latest";
  const url = provider === "clef" ? `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/@cf/cloudflare/clef`
    : "https://api.typesafe.ai/v1/systemone";
  return async (state, questions) => {
    if (!questions.length) return [];
    try {
      const res = await fetcher(url, {
        method: "POST", signal: AbortSignal.timeout(20_000), headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({ model, state, questions: Object.fromEntries(questions.map(q => [q.name, question(q)])) }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      const result = provider === "clef" ? json.result : json;
      if (!result?.answers) return null;
      if (result.usage) onUsage({ model: result.model ?? model, input: result.usage.input_tokens ?? 0, output: result.usage.output_tokens ?? 0, cacheRead: 0 });
      return questions.flatMap(q => answer(q, result.answers[q.name]));
    } catch { return null; }
  };
}
