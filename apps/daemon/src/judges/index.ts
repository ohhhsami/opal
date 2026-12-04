// Judges: small, fast models that answer typed questions and cannot write text.
// A judge flags or routes. It never blocks. If it is off or fails, the caller carries on without it.
import { type JudgeAnswer, type JudgeQuestion } from "@egg/schema";

export type Judge = (state: string, questions: JudgeQuestion[]) => Promise<JudgeAnswer[] | null>;

export type JudgeUsage = { model: string; input: number; output: number; cacheRead: number };

/** OpenAI's Decisions API: yes or no, a choice, or a score, with probabilities. Up to 400 questions a request. */
export function openaiJudge(key: string, model = "gpt-6-luna", onUsage?: (u: JudgeUsage) => void, fetcher: typeof fetch = fetch): Judge {
  return async (state, questions) => {
    if (!questions.length) return [];
    const body = {
      model, input: state,
      questions: questions.slice(0, 400).map((q) => q.type === "yesno" ? { type: "predicate", name: q.name, instructions: q.instructions }
        : q.type === "choice" ? { type: "choice", name: q.name, instructions: q.instructions, choices: q.choices }
        : { type: "score", name: q.name, instructions: q.instructions, levels: q.levels }),
    };
    try {
      const res = await fetcher("https://api.openai.com/v1/decisions", { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
      if (!res.ok) return null;
      const json = (await res.json()) as { answers: { type: string; name: string; probability?: number; choice?: string; score?: number; confidence?: number }[]; usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } } };
      if (json.usage) { const cached = json.usage.input_tokens_details?.cached_tokens ?? 0; onUsage?.({ model, input: Math.max(0, (json.usage.input_tokens ?? 0) - cached), output: json.usage.output_tokens ?? 0, cacheRead: cached }); }
      return json.answers.flatMap((a): JudgeAnswer[] => {
        const q = questions.find((x) => x.name === a.name);
        if (!q || a.type === "refusal") return [];
        if (a.type === "predicate") return [{ type: "yesno", name: a.name, probability: a.probability ?? 0.5 }];
        if (a.type === "choice") return [{ type: "choice", name: a.name, choice: a.choice ?? "", confidence: a.confidence ?? 0 }];
        // A score is the weighted average of level indices; normalise it to 0..1 across the levels.
        const levels = q.type === "score" ? q.levels.length : 2;
        return [{ type: "score", name: a.name, score: (a.score ?? 0) / Math.max(1, levels - 1), confidence: a.confidence ?? 0 }];
      });
    } catch { return null; }
  };
}

/** No judge configured: every caller carries on with what it computed in code. */
export const noJudge: Judge = async () => null;

export const SCORE_LEVELS = [
  { label: "none", description: "Not at all" }, { label: "little", description: "Barely" }, { label: "partly", description: "About half" },
  { label: "mostly", description: "Largely" }, { label: "fully", description: "Completely" },
];
