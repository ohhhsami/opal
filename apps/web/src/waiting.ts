// What is waiting for the owner's yes or no, and which of it still needs a toast.
import { heartbeatAppUrl, type Approval, type Card, type OutMessage, type OwnerRequest, type Proposal, type SetupRequest, type Suggestion } from "@egg/schema";
import { ApiError, del, post } from "./api.ts";
import { getState, type Nav, type State, setState, toast } from "./state.ts";

/** `because`: the heartbeat brought it back. It shows in the nudge's place, with its own answers, under the nudge's title. */
export type Waiting = { key: string; because?: Suggestion } & (
  | { kind: "proposal"; proposal: Proposal }
  | { kind: "setup"; setup: SetupRequest }
  | { kind: "work"; request: OwnerRequest; action: string; detail: string }
  | { kind: "review"; title: string; detail: string; action: string; hatchling: string; target: { growth: string } | { draft: string } }
  | { kind: "choice"; card: Card }
  | { kind: "approval"; hatchling: string; approval: Approval }
  | { kind: "message"; message: OutMessage }
  | { kind: "nudge"; nudge: Suggestion }
);

export function waitingOwner(w: Waiting): string | undefined {
  switch (w.kind) {
    case "setup": return w.setup.hatchling;
    case "work": return w.request.hatchling;
    case "review": return w.hatchling;
    case "proposal": return w.proposal.hatchling;
    case "approval": return w.hatchling;
    case "message": return w.message.hatchling;
    case "nudge": return w.nudge.hatchlings[0];
    case "choice": return w.card.by;
  }
}

type WaitingState = Pick<State, "proposals" | "cards" | "dismissed">
  & Partial<Pick<State, "requests" | "otherDecisions" | "otherQuestions" | "growth" | "creatureDrafts" | "definition" | "watching" | "setups" | "approvals" | "messages" | "nudges" | "answered">>
  & { nav: Pick<Nav, "chat" | "talk" | "to" | "stage"> & Partial<Pick<Nav, "overlay" | "subject">> };

const workKey = (r: OwnerRequest) => `work:${r.id}:${r.run ?? ""}`;

/** Only work with an owner decision. The helper, its parent and any existing card share one prompt (E6). */
function workDecision(r: OwnerRequest, s: WaitingState): Waiting | undefined {
  if (s.definition && r.hatchling !== "h_first" && !s.definition.hatchlings[r.hatchling]) return;
  if (r.pendingStep || r.retryAt !== undefined || (r.status !== "waiting" && r.status !== "open")) return;
  if (r.run && s.proposals.some(p => p.status === "waiting" && p.run === r.run)) return;
  const card = (action: string, detail: string): Waiting => ({
    kind: "work", key: workKey(r), request: r, action, detail,
  });
  if (r.questions?.length) {
    const missing = r.questions.find(q => !q.optional && !s.answered?.includes(q.card)
      && !s.cards.some(c => c.kind === "choice" && (c.id === q.card || c.content.askId === q.askId)));
    if (missing) return card("Answer", missing.question);
    return;
  }
  if (r.status === "waiting" && r.note === "Waiting for you") return card("Answer", r.said || r.note);
  if (r.options.length) return card("Choose goal", "Pick another way");
  if (r.completionCheck === "unconfirmed") return card("Review", "Completion unconfirmed");
  if (r.status !== "open" || r.note === "carried" || r.completionCheck === "pending" || r.completionCheck === "checking") return;
  if (r.note === "Model access needed") {
    if (s.setups?.some(p => p.target.kind === "helper-model" && p.hatchling === r.hatchling)) return;
    return card("Review", "Retry after model setup");
  }
  return card("Review", r.note || "Try again?");
}

/** How many proposals the open thread lists itself. */
export const THREAD_SHOWS = 3;
const KEY = "egg.waiting.dismissed";
const ANSWERED = "egg.waiting.answered";

/**
 * A toast is for what cannot be seen where the owner is. A proposal the open thread already lists needs none, nor
 * does a choice card while the canvas is open. What a cloud computer asks is only in its hatchling's sheet, so it
 * always gets one, first, until it is answered or runs out of time. What the heartbeat raised comes last: it is
 * the least pressing, and is nowhere else. One put away stays away.
 * `all` is what the bell collects: everything that waits, put away or not, seen elsewhere or not.
 */
export function waitingFor(s: WaitingState, now = Date.now(), all = false): Waiting[] {
  const elsewhere = s.otherQuestions?.filter(q => !s.cards.some(c => c.id === q.id)) ?? [];
  if (elsewhere.length) s = { ...s, cards: [...s.cards, ...elsewhere] };
  const gone = new Set(all ? [] : s.dismissed);
  const answered = new Set(s.answered ?? []);
  const thread = !all && s.nav.chat && !s.nav.talk && !s.nav.to;
  const proposals = s.proposals.filter((p) => p.status === "waiting");
  const listed = new Set(thread ? proposals.slice(0, THREAD_SHOWS).map((p) => p.id) : []);
  const out: Waiting[] = [];
  for (const [hatchling, list] of Object.entries(s.approvals ?? {})) for (const a of list) if (a.status === "waiting" && Date.parse(a.expiresAt) > now && !answered.has(a.id)) out.push({ key: a.id, kind: "approval", hatchling, approval: a });
  // A message to someone goes nowhere until the owner says so: it always shows.
  for (const m of s.messages ?? []) if (m.status === "waiting" && Date.parse(m.expiresAt) > now) out.push({ key: m.id, kind: "message", message: m });
  for (const p of proposals) if (!listed.has(p.id)) out.push({ key: p.id, kind: "proposal", proposal: p });
  for (const c of s.cards) if ((all || s.nav.stage !== "open" || elsewhere.includes(c)) && c.kind === "choice" && c.content.question && !answered.has(c.id)) out.push({ key: c.id, kind: "choice", card: c });
  // The owner is already at the setup controls. Keep the bell, without covering them (E6).
  if (all || (s.nav.overlay !== "apps" && s.nav.overlay !== "settings")) {
    for (const setup of s.setups ?? []) {
      if (!all && setup.target.kind === "helper-model" && s.nav.overlay === "hatchling" && s.nav.subject === setup.hatchling) continue;
      out.push({ key: setup.id, kind: "setup", setup });
    }
  }
  for (const r of [...s.requests ?? [], ...s.otherDecisions ?? []]) {
    if (!all && s.watching === r.id) continue;
    const work = workDecision(r, s);
    if (work) out.push(work);
  }
  // Only a build already attempted needs a decision. New ideas stay in Growth (E13).
  for (const g of Object.values(s.growth ?? {})) {
    if (!all && s.nav.overlay === "growth" && s.nav.subject === g.subject) continue;
    for (const p of g.paths) {
      if (p.status !== "suggested" || !p.issue) continue;
      if (s.setups?.some(x => x.hatchling === g.subject && x.target.kind === "helper-model")) continue;
      out.push({ key: "growth:" + g.subject + ":" + p.id, kind: "review", target: { growth: g.subject },
        hatchling: g.subjectKind === "hatchling" ? g.subject : "h_first", title: p.title, detail: p.issue, action: "Open Growth" });
    }
  }
  // The turntable only shows one draft. Each can be brought to the front without keeping it.
  if (all) for (const draft of s.creatureDrafts ?? []) {
    out.push({ key: "draft:" + draft.id, kind: "review", target: { draft: draft.id }, hatchling: draft.hatchling ?? "h_first",
      title: draft.doc.name || "New creature", detail: "Keep this look?", action: "Preview" });
  }
  // A nudge for the owner's own answer carries what it is about, with that thing's answers, and takes its toast's place.
  // One about something no longer waiting is not shown: there is nothing left to answer.
  const covered = new Set<string>();
  for (const n of s.nudges ?? []) {
    const o = n.opens;
    if (!o || o.kind === "page" || o.kind === "app") {
      if (o?.kind !== "app" || heartbeatAppUrl(o.id)) out.push({ key: n.id, kind: "nudge", nudge: n });
      continue;
    }
    const p = o.kind === "proposal" ? proposals.find((x) => x.id === o.id) : undefined;
    const c = o.kind === "choice" ? s.cards.find((x) => x.kind === "choice" && x.content.askId === o.id && !answered.has(x.id)) : undefined;
    const a = o.kind === "approval" ? Object.entries(s.approvals ?? {}).flatMap(([h, list]) => list.filter((x) => x.id === o.id && !answered.has(x.id) && x.status === "waiting" && Date.parse(x.expiresAt) > now).map((x) => [h, x] as const))[0] : undefined;
    if (p) out.push({ key: n.id, kind: "proposal", proposal: p, because: n });
    else if (c) out.push({ key: n.id, kind: "choice", card: c, because: n });
    else if (a) out.push({ key: n.id, kind: "approval", hatchling: a[0], approval: a[1], because: n });
    else continue;
    covered.add(o.kind === "choice" ? c!.id : o.id);
  }
  return out.filter((w) => !gone.has(w.key) && (w.because || !covered.has(w.key)));
}

/** What was put away, or said to be answered, is remembered across a reload, for as long as the thing still waits. */
export function loadDismissed(): void {
  const s = getState();
  const still = new Set(waitingFor(s, Date.now(), true).map(w => w.key));
  const kept = (key: string) => { try { return JSON.parse(globalThis.localStorage?.getItem(key) ?? "[]") as string[]; } catch { return []; } };
  // What was answered is kept whole: it is only ever the last 60, and a cloud's list may not have arrived yet.
  setState({ dismissed: kept(KEY).filter((k) => still.has(k)), answered: kept(ANSWERED) });
}

export function dismiss(key: string): void {
  setState((s) => ({ dismissed: [...s.dismissed.filter((k) => k !== key), key].slice(-60) }));
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(getState().dismissed)); } catch { /* not kept */ }
}

export async function skipSetup(id: string): Promise<void> {
  await del("/api/setup/requests/" + encodeURIComponent(id));
  setState(s => ({ setups: s.setups.filter(p => p.id !== id) }));
}

/** The kinds of card the owner can say they already answered: what a helper asks, not a reminder or a message. */
export const answerable = (w: Waiting): boolean => w.kind === "proposal" || w.kind === "approval" || w.kind === "choice";

/**
 * The owner already answered this some other way, or it is out of date. It goes, and nothing reaches the helper:
 * a proposal is taken back as the talk moving past it, which no one declined; what a cloud computer asks and a
 * choice are only forgotten on this page, and run out of time where they were raised. A reminder that carried it goes too.
 */
export async function markAnswered(w: Waiting): Promise<void> {
  if (w.because) await decideNudge(w.because.id, false);
  if (w.kind === "proposal") {
    try { await post(`/api/proposals/${w.proposal.id}/answered`, {}); }
    catch (e) { if (!(e instanceof ApiError) || e.status !== 404) throw e; }
    setState((s) => ({ proposals: s.proposals.filter((p) => p.id !== w.proposal.id) }));
    return;
  }
  const id = w.kind === "approval" ? w.approval.id : w.kind === "choice" ? w.card.id : null;
  if (!id) return;
  setState((s) => ({ answered: [...s.answered.filter((k) => k !== id), id].slice(-60) }));
  try { globalThis.localStorage?.setItem(ANSWERED, JSON.stringify(getState().answered)); } catch { /* not kept */ }
}

/**
 * The owner's answer to what a cloud computer asks. It stays in view until the cloud says it took it; one that ran
 * out of time or was answered elsewhere goes with a word why. Any other failure leaves it there, to try again.
 */
export async function allowCloud(hatchling: string, approval: string, decision: "once" | "always" | "deny", remark = ""): Promise<void> {
  const gone = () => setState((s) => ({ approvals: { ...s.approvals, [hatchling]: (s.approvals[hatchling] ?? []).filter((a) => a.id !== approval) } }));
  try { await post(`/api/cloud/${hatchling}/approve`, { approval, decision, ...(remark.trim() ? { remark: remark.trim() } : {}) }); gone(); }
  catch (e) {
    if (!(e instanceof ApiError) || ![404, 409].includes(e.status)) throw e;
    gone();
    toast(e.message);
  }
}

/**
 * The owner takes what the heartbeat raised, or says not now. The daemon's answer is the list that stays. One that
 * is already gone (taken elsewhere, or past its day) goes with a word why.
 */
export async function decideNudge(id: string, take: boolean, words = ""): Promise<void> {
  try { setState({ nudges: (await post<{ nudges: Suggestion[] }>(`/api/nudges/${id}`, { take, ...(words.trim() ? { words: words.trim() } : {}) })).nudges }); }
  catch (e) {
    if (!(e instanceof ApiError) || e.status !== 404) throw e;
    setState((s) => ({ nudges: s.nudges.filter((n) => n.id !== id) }));
    toast(e.message);
  }
}
