// Setup can outlive a thread. Keep the original request so the bell can follow it from a prerequisite
// (e.g. sign in to Opal) to the actual app, without ever connecting on the owner's behalf (E9).
import { API_KEY, newId, personalWebsite, siteOf, type AppBinding, type CloudModel, type SetupRequest } from "@egg/schema";
import { appMark } from "../cloud/app-access.ts";
import type { Services } from "../services.ts";
import { currentWork, releaseWork, resumeAfterSetup, type SetupWork } from "./setup-work.ts";
import { short, type Resolution } from "./setup-app.ts";

export const setupKinds = ["app", "site", "channel", "heartbeat", "cloud", "polish", "computer"] as const;
export type SetupKind = typeof setupKinds[number];
type HelperIssue = "helper-model" | "helper-computer" | "helper-quota";
type Pending = { kind: SetupKind | HelperIssue; more?: SetupWork[]; name: string; card: SetupRequest; forComputers?: boolean; work?: SetupWork };
const KEY = "setup:pending";

function key(kind: Pending["kind"], name: string) {
  if (kind.startsWith("helper-")) return kind + ":" + name;
  if (kind === "app" || kind === "site") {
    const site = personalWebsite(name)?.site ?? (kind === "site" && siteOf(name));
    if (site) return "site:" + site;
  }
  return kind + ":" + (["app", "channel", "heartbeat"].includes(kind) ? short(name) : "");
}

function pending(s: Services): Pending[] {
  const saved = s.egg.db.meta(KEY);
  if (saved) return JSON.parse(saved);
  // Older versions only kept the guide in chat. Recover named connections from the current conversation once.
  const recent = new Map<string, Pending>();
  for (const bubble of s.stage.dialogue(s.stage.thread, 80)) {
    const guide = bubble.setupGuide;
    if (guide?.target.kind !== "app" || !guide.target.name) continue;
    const name = guide.target.name;
    const kind = siteOf(name) ? "site" : "app";
    recent.set(key(kind, name), { kind, name, card: { ...guide, title: bubble.text, hatchling: bubble.hatchling ?? "h_first", id: bubble.id } });
  }
  const initial = [...recent.values()].reverse();
  s.egg.db.setMeta(KEY, JSON.stringify(initial));
  return initial;
}

export const waitingSetups = (s: Services) => pending(s).map(p => p.card);

function save(s: Services, list: Pending[]) {
  s.egg.db.setMeta(KEY, JSON.stringify(list));
  s.egg.stream.emit({ type: "setups", setups: list.map(p => p.card) });
}

export function setupId(s: Services, kind: SetupKind, name: string) {
  return pending(s).find(p => key(p.kind, p.name) === key(kind, name))?.card.id;
}

function jobs(p: Pending): SetupWork[] {
  return p.work ? [p.work, ...p.more ?? []] : [];
}

// One guide can unblock several requests in different conversations. Each keeps its own owner.
export function joinSetup(s: Services, id: string, work: SetupWork) {
  const list = pending(s);
  const p = list.find(row => row.card.id === id);
  if (!p?.work) return releaseWork(s, work, "Check access before continuing");
  if (!jobs(p).some(w => w.request === work.request)) (p.more ??= []).push(work);
  save(s, list);
}

export function activeSetup(s: Services, kind: SetupKind, name: string) {
  return pending(s).find(p => jobs(p).some(w => currentWork(s, w)) && key(p.kind, p.name) === key(kind, name));
}

export function enqueueSetup(s: Services, kind: SetupKind, name: string, card: SetupRequest, work?: SetupWork) {
  const rest = pending(s).filter(p => p.card.id !== card.id && key(p.kind, p.name) !== key(kind, name));
  save(s, [{ kind, name, card, work }, ...rest]);
}

/** Recognise the structured refusal and workers deployed before the limit changed. */
export function computerLimit(error: unknown): string | undefined {
  if (!(error instanceof Error) || !error.message.startsWith("Cloud 403: ")) return;
  try {
    const body = JSON.parse(error.message.slice("Cloud 403: ".length));
    if (body.detail === "computer-limit") return body.error;
    if (body.error === "No room for another computer") return "Cloud computer limit reached";
  } catch { /* Other 403s keep their own reason. */ }
}

export function computerIssue(s: Services, id: string, error?: unknown) {
  const limit = computerLimit(error);
  helperIssue(s, id, "helper-computer", error ? {
    title: limit ?? "Computer setup failed",
    target: { kind: "retry-computer", hatchling: id, ...(limit ? { full: true } : {}) },
  } : undefined);
}

/** One alert per issue and computer. Polling keeps the same id and toast dismissal (E6, E9). */
export function helperIssue(s: Services, hatchling: string, kind: HelperIssue, issue?: Pick<SetupRequest, "title" | "target">) {
  if (!s.cloud.connected) return;
  if (hatchling === "h_first") {
    if (kind !== "helper-computer" || !s.phone.half()) return;
  } else if (s.egg.definition.hatchlings[hatchling]?.runs !== "cloud+local") return;
  const list = pending(s);
  const previous = list.find(p => p.kind === kind && p.name === hatchling);
  if (!issue) {
    if (previous) save(s, list.filter(p => p !== previous));
    return;
  }
  if (previous?.card.title === issue.title && JSON.stringify(previous.card.target) === JSON.stringify(issue.target)) return;
  const card: SetupRequest = { id: newId("card"), hatchling, steps: [], ...issue };
  save(s, [{ kind, name: hatchling, card }, ...list.filter(p => p !== previous)]);
}

export function modelSetup(s: Services, hatchling: string, need: CloudModel | null) {
  if (!need) return helperIssue(s, hatchling, "helper-model");
  const title = need.access === "key" ? API_KEY[need.agent] + " needed" : (need.agent === "codex" ? "ChatGPT" : "Claude") + " sign-in needed";
  helperIssue(s, hatchling, "helper-model", { title, target: { kind: "helper-model", hatchling, ...need } });
}

/** Forget alerts for computers that left this workspace or account. One cloud connection serves every helper. */
export function reconcileHelperSetups(s: Services, reset = false) {
  const helpers = Object.values(s.egg.definition.hatchlings).filter(h => h.kind !== "first" && h.runs === "cloud+local");
  if (!s.egg.db.meta(KEY) && !helpers.length) return;
  const list = pending(s);
  const kept = list.filter(p => {
    if (p.kind === "helper-computer" && p.name === "h_first") return !reset && s.cloud.connected && !!s.phone.half();
    if (p.forComputers) return helpers.length && !s.cloud.connected;
    return !p.kind.startsWith("helper-") || (!reset && s.cloud.connected && helpers.some(h => h.id === p.name));
  });
  if (!s.cloud.connected && helpers.length && !kept.some(p => p.kind === "cloud")) {
    const account = s.reach.connected;
    kept.unshift({ kind: "cloud", name: "", forComputers: true, card: { id: newId("card"), hatchling: "h_first", steps: [],
      title: account ? "Sign in to Opal for cloud helpers" : "Connect cloud helpers", target: { kind: account ? "account" : "cloud" } } });
  }
  if (kept.length !== list.length || kept[0] !== list[0]) save(s, kept);
}

export function skipSetup(s: Services, id: string) {
  const list = pending(s);
  const rest = list.filter(p => p.card.id !== id || p.kind === "helper-model");
  if (rest.length === list.length) return;
  save(s, rest);
  const removed = list.find(p => p.card.id === id);
  if (removed) for (const work of jobs(removed)) releaseWork(s, work, "Setup postponed");
}

export function finishSetup(s: Services, kind: SetupKind, name: string, ready: string, binding?: AppBinding) {
  const list = pending(s);
  const found = list.find(p => key(p.kind, p.name) === key(kind, name));
  if (!found || (found.kind === "site" && binding?.kind === "direct")) return;
  save(s, list.filter(p => p !== found));
  for (const work of jobs(found)) resumeAfterSetup(s, work, ready, binding);
}

export async function refreshPending(s: Services, resolve: (s: Services, kind: SetupKind, name: string) => Promise<Resolution>, appTasksOnly = false) {
  if (appTasksOnly && !s.egg.db.meta(KEY)) return;
  const changes = new Map<string, SetupRequest | { ready: string; binding?: AppBinding }>();
  const mark = appMark(s);
  for (const { kind, name, card, work } of pending(s)) {
    if (appTasksOnly && (!work || kind !== "app" && kind !== "site")) continue;
    if (kind === "helper-computer" || kind === "helper-quota") continue;
    if (kind === "helper-model") {
      // The same state read as the helper sheet updates the card. A failed read proves nothing.
      if (s.cloud.connected) await s.cloud.helperState(name).catch(() => undefined);
      continue;
    }
    const result = await resolve(s, kind, name).catch(() => null);
    if (!result || typeof result === "string") continue;
    changes.set(card.id, "ready" in result ? result : { ...card, ...result, title: work ? result.title.replace(/\?$/, "") + " to continue?" : result.title });
  }
  if (!changes.size || mark !== appMark(s)) return;
  // A newer request or a dismissal wins over a slow status check.
  const current = pending(s);
  const resume: (() => void)[] = [];
  const next = current.flatMap(p => {
    const card = changes.get(p.card.id);
    if (p.work && !jobs(p).some(w => currentWork(s, w))) return [];
    if (!card || !("ready" in card)) return [{ ...p, card: card ?? p.card }];
    for (const work of jobs(p)) resume.push(() => resumeAfterSetup(s, work, card.ready, card.binding));
    return [];
  });
  if (JSON.stringify(next) !== JSON.stringify(current)) save(s, next);
  for (const start of resume) start();
}
