// The judge can select an unfinished step from the plan without inventing work for the owner.
import { actionWords, type OwnerRequest, type RunDetails } from "@egg/schema";
import type { Judge } from "../judges/index.ts";

type Outcome = { kind: "done" | "you" | "part" | "none"; nextStep?: string };

export async function assessRequest(judge: Judge, request: OwnerRequest, said: string, save?: RunDetails["lastSave"]): Promise<Outcome> {
  if (!said.trim() && (!save || save.undone)) return { kind: "part" };
  const steps = (request.queue ?? "").split(/\r?\n/).map(line => line.replace(/^\s*(?:\d+[.)]|[-*•])\s+/, "").trim()).filter(Boolean);
  // A report can name a narrower gap than a plan step, or supply one when there was no plan.
  const sentences = Array.from(new Intl.Segmenter("en", { granularity: "sentence" }).segment(said), s => s.segment.trim())
    .filter(s => s && s.length <= 240).slice(-8);
  const state = [
    `The user asked:\n${request.text}`,
    request.queue && `The helper's planned work:\n${request.queue}`,
    save && `Most recent save receipt: ${save.summary}${save.undone ? " (undone)" : ""}`,
    `The helper's last reply:\n${said}`,
  ].filter(Boolean).join("\n\n");
  const answers = await Promise.race([
    judge(state, [{
      type: "choice", name: "left",
      instructions: "Assess the requested deliverable. A caveat in a delivered result (such as stock or delivery needing confirmation) is unfinished work only if confirming it was requested. A save receipt establishes only what it names. Select a specific outstanding step when the evidence identifies one.",
      choices: [
        { value: "done", description: "The requested work was delivered or the question was answered. Optional follow-ups do not keep it open." },
        { value: "you", description: "The helper asks the user a question it needs answered to finish." },
        { value: "none", description: "The helper could not do the requested work or did something else instead." },
        ...steps.map((step, i) => ({ value: `step_${i}`, description: `This is the first planned step that still needs work: ${step}` })),
        ...sentences.map((line, i) => ({ value: `gap_${i}`, description: `This report identifies the specific requested work still missing: ${line}` })),
        { value: "part", description: "Requested work is missing, but none of the listed steps identifies the missing work precisely." },
      ],
    }]).catch(() => null),
    new Promise<null>(resolve => setTimeout(() => resolve(null), 4000).unref()),
  ]);
  const answer = answers?.find(a => a.type === "choice" && a.name === "left");
  if (answer?.type !== "choice" || answer.confidence < 0.6) {
    // A promise alone does not answer even a plain question.
    const promised = /^(?:(?:okay|ok|sure|yes)[,.!]?\s+)?(?:i|we)(?:['’]ll| will|(?:['’]m| am| are) going to)\b/i;
    const acknowledgement = /^(ok(?:ay)?|sure|yes|understood|got it)[.!]?$/i;
    if (sentences.some(line => promised.test(line)) && sentences.every(line => promised.test(line) || acknowledgement.test(line))) return { kind: "part" };
    const action = /\b(save|publish|update|change|create|build|send|delete|schedule|attach|upload|write to|edit)\b/i.test(actionWords(request.text));
    return { kind: action && (!save || save.undone) || !said.trim() ? "part" : "done" };
  }
  const step = steps.find((_, i) => answer.choice === `step_${i}`);
  const gap = sentences.find((_, i) => answer.choice === `gap_${i}`);
  if (step || gap) return { kind: "part", nextStep: step ?? gap };
  const kind = answer.choice;
  return { kind: kind === "you" || kind === "part" || kind === "none" || kind === "done" ? kind : "part" };
}
