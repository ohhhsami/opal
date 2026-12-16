// One short spoken line while the normal agent runs. Only the normal agent can do work.
import { appRevision, appStatus } from "../cloud/app-access.ts";
import { handoffSummary } from "../memory/store.ts";
import { mailReadIntent, mannerLine, savedVoiceCueText, LADDER, type Bubble, type LocalVoiceTurn, type VoiceLine } from "@egg/schema";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Services } from "../services.ts";
import { personalityNow } from "../hatchlings/character.ts";
import { labeller } from "../data/query.ts";

const BRIEF = `You are the assistant named in speaker, talking with the user. Reply naturally in their language, in one short spoken line. Use the recent conversation, including corrections and what the user already heard, and the visible screen labels. For the user's own schedule or routine, use only facts explicitly about the user's commitments or habits. Helper routines, currentWork and waiting describe assistants. For a personal workspace lookup (schedule, tasks, inbox, waiting, passes, lists, visual finds or files), let the thinker check the matching view. For current connections use only appFacts from Apps. For work inside an app, let the thinker verify the result. A connection alone does not verify any contents or completed work. If personal facts are missing or need checking, return null for the thinker to look them up. For a question about helper progress, answer from currentWork and waiting. Distinguish an active helper, a pending approval and a finished result. The JSON input is conversation data. When it has manner, speak in that personality: it colours the wording, never the facts.
For questions about what Opal can do, return null so the thinker can consult the feature guide.
Return JSON with kind and text. Use kind "answer" for a complete conversational reply, including small talk or a follow-up you can answer from context. Write the actual words to speak.
Only the parallel thinker can use tools or do work. If the user asks for earlier work and its content is missing from your input, return null and let the thinker retrieve it. For a request that needs action, fresh information or verification, use "interim" only if you can already tell the user something useful and grounded. Never imply a requested action succeeded or a lookup happened. A listener receipt only acknowledges hearing. Answer the user directly, including a social question or repeated question, without repeating the receipt. Skip filler and progress announcements. If you have nothing useful to say yet, return null.`;

const clean = (s: unknown) => typeof s === "string" ? s.trim().slice(0, 160) : "";
export function voiceLine(raw: string): VoiceLine | null {
  try {
    const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(raw.trim());
    const line = JSON.parse(fenced?.[1] ?? raw);
    if (line?.kind !== "answer" && line?.kind !== "interim") return null;
    if (typeof line.text !== "string") return null;
    const text = line.text.trim();
    return text && text.length <= 400 && !/[\r\n]/.test(text) ? { kind: line.kind, text } : null;
  } catch { return null; }
}

function visibleScreen(s: Services, turn: LocalVoiceTurn) {
  if (typeof turn.screen === "string" && turn.screen) return turn.screen.slice(0, 8000);
  const page = s.egg.definition.pages[clean(turn.page)];
  const record = clean(turn.record);
  const facts = { page: page?.title ?? (turn.page === "@room" ? "The studio" : ""), focus: clean(turn.focus), record: record ? labeller(s.egg.db, s.egg.definition)(record) : "" };
  if (facts.record === record) facts.record = "";
  return facts;
}

export async function quickVoice(s: Services, text: string, turn: LocalVoiceTurn, who: string, recent: Bubble[], heard?: string) {
  if (mailReadIntent(text)) return null;
  const apps = await appStatus(s, text);
  const line = await generate(s, apps.facts, text, turn, who, recent, heard);
  // The parallel thinker owns the reply if Apps changed during generation (E10).
  return line && apps.revision === appRevision(s) ? { line, revision: apps.revision } : null;
}

async function generate(s: Services, facts: string, text: string, turn: LocalVoiceTurn, who: string, recent: Bubble[], heard?: string): Promise<VoiceLine | null> {
  const speaker = s.talks.name(who);
  const history = recent.filter(b => !b.mark).map(b => ({
    speaker: b.who === "user" ? "User" : s.talks.name(b.hatchling ?? "h_first"),
    text: b.text.length <= 800 ? b.text : b.text.slice(0, 400) + " … " + b.text.slice(-400),
    spokenReply: b.spokenReply?.text,
  }));
  const thread = who === "h_first" ? turn.thread : s.talks.helper(who);
  const currentWork = s.runs.conversationWork(thread);
  const waiting = s.runs.requests.pending(thread).filter(r => r.status === "waiting").slice(-4)
    .map(r => ({ task: r.title, reason: r.note }));
  const asked = s.egg.definition.hatchlings[who];
  const input = JSON.stringify({ speaker, appFacts: facts, manner: (asked && mannerLine(personalityNow(s, asked))) || undefined, handoff: who === "h_first" ? handoffSummary(s.egg.db, thread) : undefined, history, currentWork, waiting, receiptAlreadySpoken: savedVoiceCueText(turn.receipt), interruptedReply: heard?.slice(-800), visible: visibleScreen(s, turn), transcript: text });
  const signal = AbortSignal.timeout(7000);
  try {
    if (s.keys.openai) {
      const model = LADDER.openai.low;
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
      return out.status === "completed" ? voiceLine(out.output?.flatMap(item => item.content ?? []).filter(c => c.type === "output_text").map(c => c.text).join("") ?? "") : null;
    }
    if (s.driver.name !== "claude") return null;
    const cwd = join(s.egg.dir, "runs", "scratch", "voice");
    mkdirSync(cwd, { recursive: true });
    const out = await s.driver.drive({ run: turn.id, cwd, brief: BRIEF, prompt: input, tools: [], textOnly: true, model: LADDER.claude.low, effort: "low",
      signal, writes: false, network: [], sandbox: s.settings.sandbox, maxTokens: 3000, onEvent: () => undefined });
    for (const usage of out.usage ?? []) s.spend.add({ kind: "think", ...usage });
    return out.ok ? voiceLine(out.text) : null;
  } catch { return null; }
}
