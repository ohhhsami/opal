import { appHandoff, appProblem } from "../runs/app-handoff.ts";
import { CHANGED, failedLookup, siteProblemNote, UNVERIFIED, verifyDelivery } from "./app-delivery.ts";
import { checkBindings } from "./app-access.ts";
import { accountStamp } from "../runs/setup-work.ts";
import { createHash } from "node:crypto";
import { newId, type AppBinding, type BubbleAttachment, type CloudRun, type Hatchling } from "@egg/schema";
import { expectsMarkdown } from "@egg/schema";
import { verifiedFile } from "../runs/verify-file.ts";
import { saveAnswer } from "./save-answer.ts";
import { leaves, wake } from "./wake.ts";
import type { Services } from "../services.ts";

export type Expected = "answer" | "file" | "data-ops" | "definition-patch";

type Errand = { bindings?: AppBinding[]; appChange?: boolean; hatchling: string; run: string; task: string; talk?: string; thread?: string; at: string; localRun?: string; growthPath?: string; expected?: Expected; operation?: string; original?: string; account?: string; request?: string; waitingModel?: string; dispatching?: boolean; held?: boolean; overdue?: boolean; answer?: string; answeredAt?: number };

const KEY = "cloud:errands";
const EVERY_MS = 10_000;
/** A cloud run normally ends within an hour. Tell the owner when its answer is overdue. */
const OVERDUE_MS = 75 * 60_000;
export class Errands {
  private s: Services;
  private timer: ReturnType<typeof setInterval> | null = null;
  private checking = false;
  constructor(services: Services) { this.s = services; }

  private list(): Errand[] { try { return JSON.parse(this.s.egg.db.meta(KEY) ?? "[]") as Errand[]; } catch { return []; } }
  requestFor(helper: string, run: string): string | undefined {
    const local = this.list().find(e => e.hatchling === helper && e.run === run)?.localRun;
    return local ? this.s.runs.requests.ofRun(local) : undefined;
  }
  private save(list: Errand[]): void { this.s.egg.db.setMeta(KEY, JSON.stringify(list)); }

  /** Hands a task to the hatchling's cloud half. Answers what the tool says back to the agent. */
  async send(h: Hatchling, task: string, talk?: string, thread = this.s.stage.thread, localRun?: string, expected: Expected = "answer", bindings?: AppBinding[], appChange?: boolean): Promise<string> {
    if (h.runs !== "cloud+local") return "You have no computer in the cloud.";
    if (!this.s.cloud.connected) return "No cloud is connected, so your computer cannot be reached.";
    const ownerAsk = localRun ? this.s.runs.get(localRun)?.request : undefined;
    if (expectsMarkdown(task) || ownerAsk && expectsMarkdown(ownerAsk)) expected = "file";
    const request = localRun ? this.s.runs.requests.ofRun(localRun) : undefined;
    const account = accountStamp(this.s);
    const work = bindings ? { appTask: !!bindings.length, bindings, appChange } : await appHandoff(this.s, {}, task);
    if (account !== accountStamp(this.s)) return "Account changed before dispatch.";
    const problem = appProblem(h, work, this.s.cloud.connected);
    if (problem) return problem;
    const versions = work.bindings?.map(b => [b.kind, b.id, b.at]).sort() ?? [];
    const parent = request ?? localRun;
    const original = parent ? "run_" + createHash("sha256").update(JSON.stringify([account, parent, h.id, task, expected, ...versions])).digest("hex").slice(0,32) : newId("run");
    const operation = this.s.egg.db.meta("auth-retry:" + original) ?? original;
    const prior = this.s.egg.db.meta("handoff:" + operation);
    if (prior) {
      const used = JSON.parse(this.s.egg.db.meta("handoff-apps:" + operation) ?? "[]") as AppBinding[];
      const verified = await checkBindings(this.s, [...work.bindings ?? [], ...used]);
      if (account !== accountStamp(this.s) || verified === "changed") return CHANGED;
      return verified === "current" ? prior : "App access is unavailable. Check again before continuing.";
    }
    if (this.list().some(e => e.operation === operation)) return "Already accepted by your computer. The result comes back into this conversation.";
    const e: Errand = { hatchling: h.id, run: operation, operation, original, request, account, bindings: work.bindings, appChange: work.appChange, dispatching: true, task, talk, thread, localRun, expected, at: new Date().toISOString() };
    this.s.egg.db.transaction(() => {
      this.save([...this.list(), e]);
      if (localRun) this.s.runs.requests.waitOn(localRun, "Waiting for your computer");
    });
    this.watch();
    const refusal = await this.dispatch(this.s.egg.definition.hatchlings[h.id] ?? h, e);
    if (refusal) return refusal;
    this.watch();
    return "Started on your computer. Tell the user in one sentence that it is working on it, then end your turn. Its answer comes back into this conversation when it ends.";
  }

  /** The same durable handoff also keeps a growth idea working until its result arrives. */
  grow(h: Hatchling, growthPath: string, task: string): void {
    if (!this.s.cloud.connected) {
      this.s.growth.finished(h.id, growthPath, "Connect the helper’s cloud computer to run this idea.");
      return;
    }
    const operation = newId("run");
    const e: Errand = { hatchling: h.id, run: operation, operation, account: accountStamp(this.s), dispatching: true, growthPath, task, thread: this.s.stage.thread, at: new Date().toISOString() };
    this.save([...this.list(), e]);
    this.watch();
    void this.dispatch(h, e);
  }

  // Every delivery attempt, including a network retry, must still belong to its owner (E8, E9).
  private current(e: Errand, h: Hatchling | undefined): boolean {
    if (!h || this.s.egg.definition.hatchlings[e.hatchling] !== h || h.runs !== "cloud+local" ||
        e.account !== accountStamp(this.s)) return false;
    if (e.localRun && this.s.runs.get(e.localRun)?.status === "stopped") return false;
    const id = e.request ?? e.waitingModel ?? (e.localRun && this.s.runs.requests.ofRun(e.localRun));
    if (!id) return true;
    const r = this.s.runs.requests.get(id);
    const parent = this.s.steps.get(id)?.parent;
    return r?.status === "waiting" && r.run === e.localRun && r.note === "Waiting for your computer" &&
      (!parent || this.s.runs.requests.get(parent)?.status !== "dropped");
  }

  private sending = new Set<string>();
  private async dispatch(h: Hatchling, e: Errand): Promise<string | null> {
    const wanted = () => this.current(e, h);
    if (this.sending.has(e.run)) return null;
    this.sending.add(e.run);
    try {
      const task = e.growthPath ? e.task : framed(e.task, e.expected ?? "answer");
      const access = await checkBindings(this.s, e.bindings ?? []);
      if (access === "unavailable") return "Waiting to verify the app connection. Delivery will resume automatically.";
      const blocked = access === "changed" ? CHANGED : appProblem(h, { ...e, appTask: !!e.bindings?.length }, this.s.cloud.connected);
      const begun = blocked ? { run: null, error: blocked } : !wanted() ? { run: null, error: "Request or account changed." } : await this.s.cloud.runNow(h, task, "conversation", e.operation, e.localRun ? e.talk ?? e.thread : undefined, wanted, e.bindings).catch(error => {
        // A rejected digest never reached dispatch. Waiting on the same credentials would leave the idea working forever.
        if (e.growthPath && error instanceof Error && /^Cloud (401|403|404):/.test(error.message))
          return { run: null, error: "Reconnect the helper’s cloud computer and try again." };
        throw error;
      });
      if (!begun.run) {
        const needsAccess = begun.error === "needs-sign-in" || begun.error === "needs-api-key";
        // A preflight refusal happened before dispatch. Keep this exact operation queued (E8, E9).
        // A failure *after* dispatch still needs an explicit retry because delivery may be uncertain.
        const request = e.localRun && this.s.runs.requests.ofRun(e.localRun);
        if (needsAccess && request && this.s.runs.requests.get(request)?.note === "Waiting for your computer") {
          this.save(this.list().map(row => row.operation === e.operation ? { ...row, waitingModel: request } : row));
          return "Waiting for this computer's model sign-in. The setup card is in the bell. This task will resume automatically. Do not ask for another login.";
        }
        const why = needsAccess ? this.s.cloud.accessMessage(h) : `Your computer could not start. ${begun.error ?? "Try again."}`;
        this.s.egg.db.transaction(() => {
          if (e.operation && begun.error?.startsWith("Delivery is unknown")) this.s.egg.db.setMeta("handoff:" + e.operation, why);
          if (e.growthPath) this.s.growth.finished(h.id, e.growthPath, why);
          if (e.localRun) this.s.runs.requests.cloudResult(e.localRun, "open", needsAccess ? "Model access needed" : why, needsAccess ? why : undefined);
          this.save(this.list().filter(row => row.operation !== e.operation));
        });
        return why;
      }
      this.save(this.list().map(row => row.operation === e.operation ? { ...row, run: begun.run!, dispatching: false, waitingModel: undefined } : row));
      return null;
    } catch {
      return "Queued for your computer. Delivery will resume with the same request ID.";
    } finally { this.sending.delete(e.run); }
  }

  // Recheck at the point of delivery too. Polling, file verification and the judge
  // can all finish after a sign-in change. An outage keeps the original run queued.
  private async mayDeliver(e: Errand, h: Hatchling | undefined, used: AppBinding[] = [], requireUse = true, failure?: { note: string; beforeStart?: boolean }) {
    if (!e.bindings?.length && !used.length) return !e.account || e.account === accountStamp(this.s);
    const access = requireUse ? await verifyDelivery(this.s, e.bindings, used)
      : await checkBindings(this.s, [...e.bindings ?? [], ...used]);
    if (access === "unavailable" || e.account && e.account !== accountStamp(this.s)) return false;
    const wanted = e.answer !== undefined || this.current(e, h);
    if (access === "current" && wanted && !failure) return true;
    const note = access === "changed" || !wanted ? CHANGED : failure?.note ?? UNVERIFIED;
    this.s.egg.db.transaction(() => {
      if (wanted && e.answer === undefined) {
        // A failed restore never started the agent. Only a new owner attempt
        // should launch a new operation. Leave no work queued for this one.
        if (e.operation && access !== "changed" && failure?.beforeStart)
          this.s.egg.db.setMeta("auth-retry:" + (e.original ?? e.operation), newId("run"));
        this.post(e, note);
        if (e.growthPath) this.s.growth.finished(e.hatchling, e.growthPath, note);
      }
      if (e.localRun) this.s.runs.requests.cloudResult(e.localRun, "open", note);
      this.save(this.list().filter(x => x.run !== e.run));
    });
    return false;
  }

  /** Looks every few seconds while something is waiting. Called at start too, for errands from before a restart. */
  watch(): void {
    if (this.timer || !this.list().length) return;
    this.timer = setInterval(() => void this.check().catch(() => undefined), EVERY_MS);
    this.timer.unref?.();
  }

  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }

  /** One look at every waiting errand. Public for tests. */
  async check(): Promise<void> {
    if (this.checking) return;
    this.checking = true;
    try {
      for (const e of this.list()) {
        const h = this.s.egg.definition.hatchlings[e.hatchling];
        if (e.account && e.account !== accountStamp(this.s) && !e.dispatching) continue;
        // Its answer is in: it stays listed until the helper has had its turn with it (wake.ts).
        if (e.answer !== undefined) { if (await this.mayDeliver(e, h, [], false) && wake(this.s, e) === "done") this.save(this.list().filter((x) => x.run !== e.run)); continue; }
        if ((e.dispatching || e.waitingModel) && !this.current(e, h)) {
          this.save(this.list().filter(row => row.operation !== e.operation));
          if (e.localRun) this.s.runs.requests.cloudResult(e.localRun, "open", "Check access before continuing");
          if (e.growthPath) this.s.growth.finished(e.hatchling, e.growthPath, "Check access before continuing");
          continue;
        }
        if (e.waitingModel) {
          const state = await this.s.cloud.helperState(e.hatchling).catch(() => null);
          if (!state?.machine || "modelNeeded" in state || (!state.machine.signedIn?.length &&
              (!state.machine.thinksWith || state.machine.thinksWith.by === "nothing")) || !this.current(e, h)) continue;
          await this.dispatch(h!, e);
          continue;
        }
        if (e.dispatching && h) { await this.dispatch(h, e); continue; }
        let run = h ? await this.read(e) : null;
        if (h && run?.status !== "done") {
          if (!e.overdue && Date.now() - Date.parse(e.at) > OVERDUE_MS) {
            this.s.egg.db.transaction(() => {
              this.post(e, "I’m still waiting for my computer’s answer.");
              this.save(this.list().map((x) => x.run === e.run ? { ...x, overdue: true } : x));
            });
          }
          continue;
        }

        if (h) {
          if (e.account && e.account !== accountStamp(this.s)) continue;
          try { await this.s.cloud.pull(h); } catch { continue; }
          if (run?.outcome?.startsWith("pending:") || run?.outcome?.startsWith("held:")) {
            run = await this.read(e);
            if (!run || run.outcome?.startsWith("pending:")) continue;
          }
        }
        const receipts = this.s.egg.db.all<{ kind: string | null; outcome: string; note: string | null }>(
          "SELECT kind, outcome, note FROM cloud_receipts WHERE helper=? AND run=? ORDER BY seq", e.hatchling, e.run);
        const refused = receipts.find(r => r.outcome === "rejected" || r.outcome === "stale");
        const executed = run?.outcome?.startsWith("done") || run?.outcome?.startsWith("held:");
        if (h && executed && !refused && (run?.outcome?.startsWith("held:") || receipts.some(r => r.outcome === "held"))) {
          if (!e.held) this.s.egg.db.transaction(() => {
            this.post(e, "A result is waiting for your choice in Opal.");
            this.save(this.list().map(x => x.run === e.run ? { ...x, held: true } : x));
          });
          continue;
        }
        const outcome = run?.outcome ?? "";
        const artifact = e.expected === "file" && executed && !refused ? await verifiedFile(this.s, e.run, e.localRun ? this.s.runs.get(e.localRun)?.request ?? e.task : e.task, e.hatchling) : undefined;
        const missing = e.expected === "file" && !artifact || e.expected && e.expected !== "answer" && !receipts.some(r => r.kind === e.expected && r.outcome === "applied");
        const expectedName = e.expected === "file" ? "file" : e.expected === "data-ops" ? "record change" : "page or structure change";
        const needsModelAccess = outcome.includes("Nothing to think with.") || outcome.startsWith("error: Model access needed.");
        const failedRead = !!e.bindings?.length && !e.appChange && !needsModelAccess && failedLookup(run?.answer ?? "");
        const startup = siteProblemNote(this.s, e.bindings ?? [], e.run, run);
        const failure = startup ? { note: startup, beforeStart: true } : failedRead ? { note: UNVERIFIED } : undefined;
        if (!await this.mayDeliver(e, h, run?.appUses, !needsModelAccess, failure)) continue;
        // A part Opal could not keep never hides the answer itself: the words still arrive, with what was lost.
        const said = run?.answer?.trim();
        const answerOnly = !e.expected || e.expected === "answer";
        const kept = !!refused && answerOnly && !!said && !!run?.status && /^(done|undelivered)/.test(outcome);
        const answer = !h ? "The helper was removed before its answer arrived."
          : kept ? `${said}\n\nOne part of this could not be kept in Opal. ${plainNote(refused!.note)}`
          : refused ? `My computer finished, but Opal could not keep its result. ${plainNote(refused.note)}`
          : needsModelAccess ? this.s.cloud.accessMessage(h)
          : outcome && !outcome.startsWith("done") ? `My computer could not finish. ${outcome}`
          : missing ? `Opal received no ${expectedName} for this task.`
          : run?.answer?.trim() || (receipts.some(r => r.outcome === "applied") ? "Opal received the result." : "My computer finished without returning an answer.");
        if (needsModelAccess && h) this.s.cloud.requestModelAccess(h);
        const applied = receipts.some(r => r.outcome === "applied");
        const delivered = !!h && (kept || !refused && !missing && outcome.startsWith("done") && (!!said || applied));
        // Connecting the model is the owner's to do: the page asks for it, and the helper has nothing to add.
        const left = !!h && !e.growthPath && !needsModelAccess && await leaves(this.s, e, answer, delivered, applied);
        if (!await this.mayDeliver(e, h, run?.appUses, false)) continue;
        const complete = delivered && !left;
        this.s.egg.db.transaction(() => {
          this.post(e, answer, artifact, !!e.localRun && this.s.runs.requests.carries(e.localRun));
          // The worker rejected this before the agent started. A later explicit retry must not replay that refusal.
          if (e.operation && needsModelAccess) this.s.egg.db.setMeta("auth-retry:" + (e.original ?? e.operation), newId("run"));
          else if (e.operation) {
            this.s.egg.db.setMeta("handoff:" + e.operation, answer);
            if (run?.appUses?.length) this.s.egg.db.setMeta("handoff-apps:" + e.operation, JSON.stringify(run.appUses));
          }
          if (e.growthPath) this.s.growth.finished(e.hatchling, e.growthPath, delivered ? undefined : answer);
          if (e.localRun) this.s.runs.requests.cloudResult(e.localRun, complete ? "done" : "open", complete ? null : needsModelAccess ? "Model access needed" : delivered ? "Still to do" : answer.slice(0, 280), answer, artifact?.id);
          this.save(left ? this.list().map((x) => x.run === e.run ? { ...x, bindings: run?.appUses?.length ? run.appUses : e.bindings, answer, answeredAt: Date.now() } : x) : this.list().filter((x) => x.run !== e.run));
        });
        if (left && wake(this.s, { ...e, answer, answeredAt: Date.now() }) === "done") this.save(this.list().filter((x) => x.run !== e.run));
      }
    } finally {
      this.checking = false;
      if (!this.list().length) this.stop();
    }
  }

  /**
   * How the run went. A worker deployed before runs could be read one by one has only its state: the last run's
   * outcome, which holds the start of its last words.
   */
  private async read(e: Errand): Promise<CloudRun | null> {
    try {
      return await this.s.cloud.call<CloudRun>("GET", `/h/${e.hatchling}/runs/${e.run}`);
    } catch (error) {
      // Only an older worker lacks this route. Retry transient failures to read the full answer.
      if (!(error instanceof Error && error.message.startsWith("Cloud 404:"))) return null;
    }
    const last = (await this.s.cloud.helperState(e.hatchling).catch(() => null))?.lastRun;
    if (last?.id !== e.run) return null;
    const answer = last.outcome.startsWith("done: ") ? `My computer returned this preview:\n\n${last.outcome.slice(6)}` : null;
    return { id: e.run, status: "done", outcome: last.outcome, answer, endedAt: null };
  }

  private post(e: Errand, answer: string, artifact?: BubbleAttachment, requestedReply = false): void {
    const file = artifact ?? (answer.length > 600 ? saveAnswer(this.s.egg, e.hatchling, e.run, answer) : undefined);
    this.s.stage.bubble("hatchling", file ? "Your reply is attached." : answer, {
      source: "computer", ...(requestedReply ? { requestedReply: true } : {}), hatchling: e.hatchling, talk: e.talk, thread: e.thread, here: !!e.thread && !e.talk,
      ...(file ? { attachments: [file] } : {}),
    });
  }
}

/** A receipt's note for the owner. A note written by a validator (older receipts hold its raw output) is not shown. */
export function plainNote(note: string | null | undefined): string {
  const text = (note ?? "").trim();
  return !text || /^[[{]/.test(text) ? "It did not fit what Opal accepts." : text;
}

/** What the cloud half is told: the task comes from its own local half, in a conversation with the owner. */
function framed(task: string, expected: Expected): string {
  const delivery = expected === "answer" ? "" : `\nSend the requested result using egg-propose ${expected}. Opal checks the local receipt.`;
  return `${task.trim()}${delivery}\n\nThis comes from your local half, in a conversation with the owner on their Mac. Your final answer goes back to that conversation: write the requested result in full, ready for the owner to read, with sources where appropriate. Changes to the workspace go through egg-propose as always.`;
}
