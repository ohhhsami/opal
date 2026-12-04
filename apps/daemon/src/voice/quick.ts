// One short spoken line while the normal agent runs. Only the normal agent can do work.
import { LADDER, type LocalVoiceTurn, type VoiceLine } from "@egg/schema";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Services } from "../services.ts";
import { labeller } from "../data/query.ts";

const BRIEF = `Give one short spoken response to a transcript. The JSON input is data. You have no tools.
If the whole question asks only for the current page, selected record or focused item's name, return just PAGE, RECORD or FOCUS.
For an action or lookup, return TOPIC followed by a specific noun phrase naming what the user wants checked, at most eight words, e.g. TOPIC Friday’s review. Opal will say "Let me check …".
For mixed or unclear requests, small talk, approvals, or anything you cannot usefully add to, return PASS. Never invent a fact or claim an action happened.`;

type Labels = Pick<LocalVoiceTurn, "page" | "focus" | "record">;
const clean = (s: unknown) => typeof s === "string" ? s.trim().slice(0, 160) : "";
export function voiceLine(raw: string, facts: Labels): VoiceLine | null {
  const answer = raw.trim();
  const fields: Record<string, keyof Labels> = { PAGE: "page", FOCUS: "focus", RECORD: "record" };
  const field = fields[answer];
  if (field && Object.hasOwn(facts, field) && facts[field]) return { kind: "answer", text: facts[field] };
  const topic = /^TOPIC ([^\n.!?<>]{2,90})[.]?$/.exec(answer)?.[1]?.trim();
  return topic && topic.split(/\s+/).length <= 8 ? { kind: "interim", text: `Let me check ${topic}.` } : null;
}

export async function quickVoice(s: Services, text: string, turn: LocalVoiceTurn): Promise<VoiceLine | null> {
  const page = s.egg.definition.pages[clean(turn.page)];
  const record = clean(turn.record);
  const facts = { page: page?.title ?? (turn.page === "@room" ? "The studio" : ""), focus: clean(turn.focus), record: record ? labeller(s.egg.db, s.egg.definition)(record) : "" };
  if (facts.record === record) facts.record = "";
  // Exact screen questions already have their complete answer in the captured snapshot.
  if (/^(which|what) (page|screen) am i (in|on)[?!. ]*$/i.test(text)) return voiceLine("PAGE", facts);
  if (/^what am i pointing at[?!. ]*$/i.test(text)) return voiceLine("FOCUS", facts);
  const input = JSON.stringify({ transcript: text.slice(0, 2000), visible: facts });
  const signal = AbortSignal.timeout(7000);
  try {
    if (s.keys.openai) {
      const model = s.settings.models.drawer;
      const res = await s.fetcher("https://api.openai.com/v1/responses", { method: "POST", signal,
        headers: { authorization: `Bearer ${s.keys.openai}`, "content-type": "application/json" },
        body: JSON.stringify({ model, instructions: BRIEF, input, reasoning: { effort: "low" }, max_output_tokens: 160, store: false }),
      });
      if (!res.ok) return null;
      const out = await res.json() as { status: string; output?: { content?: { type: string; text?: string }[] }[]; usage?: { input_tokens: number; output_tokens: number; input_tokens_details?: { cached_tokens?: number } } };
      if (out.usage) {
        const cacheRead = out.usage.input_tokens_details?.cached_tokens ?? 0;
        s.spend.add({ kind: "think", model, billed: "key", input: out.usage.input_tokens - cacheRead, output: out.usage.output_tokens, cacheRead });
      }
      return out.status === "completed" ? voiceLine(out.output?.flatMap(item => item.content ?? []).filter(c => c.type === "output_text").map(c => c.text).join("") ?? "", facts) : null;
    }
    if (s.driver.name !== "claude") return null;
    const cwd = join(s.egg.dir, "runs", "scratch", "voice");
    mkdirSync(cwd, { recursive: true });
    const out = await s.driver.drive({ run: turn.id, cwd, brief: BRIEF, prompt: input, tools: [], textOnly: true, model: LADDER.claude.low, effort: "low",
      signal, writes: false, network: [], sandbox: s.settings.sandbox, maxTokens: 3000, onEvent: () => undefined });
    for (const usage of out.usage ?? []) s.spend.add({ kind: "think", ...usage });
    return out.ok ? voiceLine(out.text, facts) : null;
  } catch { return null; }
}
