// The owner has a connection. A helper also needs a way to use it (E1, E7, E9).
// Keep that decision separate from the owner's approval to actually run the action.
import { charterOf, hostMatches, mailReadIntent, sameBinding, type AppBinding, type Hatchling } from "@egg/schema";
import type { AccessEvent } from "./run-log.ts";
import type { RunContext } from "./tools.ts";
import { appBindings, appCheck, checkBindings } from "../cloud/app-access.ts";
import type { Services } from "../services.ts";

export type AppWork = { appTask?: boolean; bindings?: AppBinding[]; appChange?: boolean };

/** Owner retries and computer follow-ups may use just "Find the sender". Keep
 * the original connection version even when a helper paraphrases the task. */
export function retryAppWork(s: Services, request: string): AppWork {
  const previous = s.egg.db.get<{ restart_context: string | null }>(
    "SELECT r.restart_context FROM requests q JOIN runs r ON r.id=q.run WHERE q.id=? AND q.text=r.request", request);
  const work = JSON.parse(previous?.restart_context ?? "{}") as AppWork;
  return work.appTask ? { appTask: true, bindings: work.bindings, appChange: work.appChange } : {};
}

/** Some routes are identified only after a turn has started. */
export function keepAppWork(s: Services, { id, appTask, bindings, appChange }: AppWork & { id: string }) {
  if (appTask) s.egg.db.run("UPDATE runs SET restart_context=json_patch(restart_context,?) WHERE id=? AND restart_context IS NOT NULL",
    JSON.stringify({ appTask, bindings, appChange }), id);
}

/** A local turn starts the work. The verified result is delivered separately.
 * Never let an early "Done" turn a proposal or a dispatch into evidence (E1). */
export function appProgress(s: Services, id: string): string | undefined {
  const request = s.runs.requests.ofRun(id);
  const current = request && s.runs.requests.get(request);
  if (!current || current.status === "working") return;
  if (current.status === "open") return "I couldn’t verify the app result.";
  if (current.status === "waiting") {
    if (current.pendingStep?.state === "blocked") return "The helper is blocked.";
    if (current.pendingStep) return "I’ve passed this to a helper.";
    if (current.note === "Waiting for your computer") return "I’m waiting for the result.";
  }
  // Setup and permission cards speak for themselves. A result may also have
  // arrived, or the owner may have stopped this work, while the model spoke.
  return "";
}

// A setup check can be followed by a paraphrased task. Keep the original connection
// version through delegation, arrival, retry and the eventual call to computer.
export function bindApp(work: AppWork, binding: AppBinding) {
  work.appTask = true;
  if (!work.bindings?.some(b => b.kind === binding.kind && b.id === binding.id)) {
    work.bindings = [...work.bindings ?? [], binding];
  }
}

const change = /^(?:send|post|archive|delete|remove|update|edit|create|add|schedule|cancel|move|reply|mark|book|order|pay|publish)\b/i;
const read = /^(?:read|check|search|fetch|list|find|show|get|summari[sz]e|look (?:up|at|in|for)|open|pull|what(?:'s| is| are) (?:in |on )?my)\b/i;
const instructions = (text: string) => text.trim().replace(/^(?:(?:can|could|would) you )?(?:please )?/i, "");
const unrelated = /\b(?:access|permissions?|connections?|connected|sign[ -]?in|set[ -]?up|status|docs|documentation|workspace|mockups?|icons?|tutorial|columns?|fields?|dashboard)\b/i;

// A narrow fallback for a missed offer_setup. A mention, an access question or
// work on an Opal page alone must not turn into an external task.
export function inferAppWork(work: AppWork, request: string, matches: AppBinding[]) {
  if (!matches.length || work.bindings?.length) return;
  const task = instructions(request);
  if (!work.appTask && !mailReadIntent(request) && ((!read.test(task) && !change.test(task)) || unrelated.test(task))) return;
  for (const binding of matches) bindApp(work, binding);
  if (change.test(task)) work.appChange = true;
}

/** Resolve the private task when no route was already chosen on the owner's turn. */
export async function appHandoff(s: Services, run: AppWork, task: string): Promise<AppWork> {
  const action = instructions(task);
  if (!run.bindings?.length && (run.appTask || read.test(action) || change.test(action) || mailReadIntent(task))) {
    inferAppWork(run, task, await appBindings(s, task));
  }
  if (!run.appTask) return {};
  return { appTask: true, bindings: run.bindings, appChange: run.appChange || change.test(action) };
}

/** Reassurance about an account is not a second inbox request (E7, E10).
 * Keep the original parent and helper together while the computer wakes. */
export function pendingMail(s: Services, thread: string, hatchling: string, text: string) {
  const words = text.trim().replace(/’/g, "'").toLowerCase();
  const correction = /^(?:(?:but|yes|no)[, ]+)?(?:i(?:'m| am|'ve| have)? (?:already )?(?:(?:signed|logged) in(?: to gmail)?|(?:have )?gmail connected|connected gmail)|gmail is (?:already )?connected)[.! ]*$/i.test(words);
  const latest = /\b(?:latest|newest|last) (?:received )?(?:e-?mail|message)\b/i;
  // Hosted voice can append a follow-up instruction to the owner's sentence.
  const request = words.split(/\s+(?:follow up on|resume|continue) (?:the |my )?(?:existing|pending|previous|same)\b/)[0]!;
  const repeat = latest.test(request) && mailReadIntent(request) &&
    !/\b(?:send|delete|forward|reply|archive|from|about|since|before|yesterday)\b|@/.test(words);
  if (!correction && !repeat) return;
  const pending = s.runs.requests.pending(thread, hatchling).filter(q =>
    q.status === "waiting" && q.run && (q.pendingStep && q.pendingStep.state !== "blocked" ||
      q.note === "Waiting for your computer" || q.note?.startsWith("Waiting for you to let ")) &&
    (correction || latest.test(q.text)));
  const candidates = pending.flatMap(q => {
    const work = retryAppWork(s, q.id);
    const binding = work.bindings?.length === 1 && work.bindings[0];
    return !work.appChange && binding && ["gmail", "mail.google.com"].includes(binding.id) ? [{ q, binding }] : [];
  });
  if (candidates.length !== 1) return;
  const { q, binding } = candidates[0]!;
  if (q.run) return confirmMail(s, q.id, q.run, binding, repeat ? text : undefined);
}

// Only a matching follow-up needs an asynchronous connection check. Other
// turns must register immediately, even before the next utterance arrives.
async function confirmMail(s: Services, id: string, run: string, binding: AppBinding, repeat?: string) {
  if (repeat && !(await appBindings(s, repeat)).some(b => sameBinding(b, binding))) return;
  if (await checkBindings(s, [binding]) !== "current") return;
  const current = s.runs.requests.get(id);
  if (current?.run !== run || current.status !== "waiting" || current.pendingStep?.state === "blocked") return;
  if (current.note?.startsWith("Waiting for you to let ")) return "Gmail is connected. The helper is waiting to join.";
  return "Gmail is connected. I’m still waiting for the helper’s inbox check.";
}

/** Only purely informational calls are safe to continue from. A setup guide,
 * a real handoff or a queued decision is already tracked by appProgress. */
export const appInspection = (name: string) =>
  /^(?:mcp__egg__)?(?:app_status|offer_setup|other_work|read_result|check)$/.test(name);

/** A direct app goes through the worker. Only a website needs browser access. */
export function appProblem(h: Hatchling, work: AppWork, cloud: boolean): string | undefined {
  if (!work.appTask) return;
  if (!work.bindings?.length) return "Check the requested connection with offer_setup before handing over this work.";
  if (!cloud) return "The helper needs a cloud computer. Check cloud setup. Keep the app connection.";
  if (h.kind === "first" || h.runs !== "cloud+local") return "Choose a helper with runs cloud+local for this app task.";
  const { levels } = charterOf(h);
  if (work.appChange && levels["apps.change"] === "never") return "This helper cannot change apps.";
  const sites = work.bindings.filter(b => b.kind === "site");
  if ((!work.appChange || sites.length) && levels["apps.read"] === "never") return "This helper cannot read apps.";
  if (sites.length && levels.signin === "never") return "This helper cannot use saved website sign-ins.";
  const internet = h.scope.internet;
  for (const site of sites) {
    if (internet !== true && !(internet && internet.some(p => hostMatches(p, site.id))))
      return `Choose a cloud helper whose internet scope includes ${site.id}.`;
  }
}

// Give the model an actionable route on its first turn. This uses the same decision
// as bus, delegate and computer, including per-host scope and charter restrictions.
export async function appContext(s: Services, run: RunContext, request: string, log: (event: AccessEvent) => void) {
  const { facts, matches } = await appCheck(s, request, log);
  if (run.origin !== "chat") return facts;
  if (!run.bindings?.length) {
    inferAppWork(run, request, matches);
    keepAppWork(s, run);
  }
  if (!run.appTask || !run.bindings?.length) return facts;
  if (run.hatchling.kind !== "first") {
    const problem = appProblem(run.hatchling, run, s.cloud.connected);
    return [facts, problem ?? "Use computer for this app request. Only its verified result can answer the owner."].join("\n");
  }
  if (!s.cloud.connected) return facts + "\nCheck cloud setup for this request.";
  const eligible = Object.values(s.egg.definition.hatchlings).filter(h => !appProblem(h, run, true));
  const sites = run.bindings.filter(b => b.kind === "site").map(b => b.id);
  const route = eligible.length ? "Delegate to a suitable eligible helper from " + eligible.map(h => h.id).join(", ") + "."
    : "Use bus with the original task and a cloud+local helper eligible for this work.";
  return [facts, route, sites.length ? "Use the saved sign-in with internet scope for " + sites.join(", ") + "." : ""].join("\n");
}
