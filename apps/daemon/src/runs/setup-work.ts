import type { AppBinding } from "@egg/schema";
// Keep the owner's unfinished step, never a credential or a new permission (E7, E9).
import { createHash } from "node:crypto";
import type { Services } from "../services.ts";
import type { RunContext } from "./tools.ts";

export const WAITING_APP = "Waiting for app access";
export type SetupWork = { request: string; run: string; appChange?: boolean; account?: string; talk?: string; here?: boolean };

export function accountStamp(s: Services): string {
  // The worker mark includes private keys. Only persist a fingerprint.
  return createHash("sha256").update(s.reach.setupMark).digest("hex");
}

export function pauseForSetup(s: Services, run: RunContext): SetupWork | undefined {
  const requests = s.runs.requests;
  const id = requests.forHandoff(run.id, run.talk ?? run.thread);
  if (!id || requests.get(id)?.status !== "working") return;
  if (!requests.waitForSetup(id, run.id)) return;
  return { request: id, run: run.id, appChange: run.appChange, talk: run.talk, here: run.here,
    account: s.cloud.connected || s.reach.begun ? accountStamp(s) : undefined };
}

export function currentWork(s: Services, work: SetupWork) {
  const r = s.runs.requests.get(work.request);
  if (r?.run !== work.run || r.status !== "waiting" || r.note !== WAITING_APP) return;
  return r;
}

export function releaseWork(s: Services, work: SetupWork, reason: string) {
  if (currentWork(s, work)) s.runs.requests.reopen(work.request, reason);
}

export function resumeAfterSetup(s: Services, work: SetupWork, status: string, binding?: AppBinding) {
  const r = currentWork(s, work);
  if (!r) return;
  const thread = s.runs.requests.threadOf(r.id);
  const parent = s.steps.get(r.id)?.parent;
  if (!thread || !s.egg.definition.hatchlings[r.hatchling] ||
      (work.account && work.account !== accountStamp(s)) ||
      (parent && s.runs.requests.get(parent)?.status === "dropped") ||
      s.runs.get(work.run)?.status === "stopped") {
    releaseWork(s, work, "Check access before continuing");
    return;
  }
  // The guide was consumed synchronously. Start beside other work, in the original conversation.
  const failed = () => releaseWork(s, work, "Ready to continue");
  void s.runs.start({
    origin: "chat", source: "chat", appTask: true, appChange: work.appChange, bindings: binding ? [binding] : undefined, hatchling: r.hatchling, thread, talk: work.talk, here: work.here,
    request: r.text, topic: r.topic ?? undefined, again: r.id, busy: "beside",
    extra: `Apps found a connection for this paused request. Delegate the work to a helper if you are Opal. ${status}
Resume only the unfinished step. Check current permission before acting. Do not repeat completed work or assume any approval for changes, sending, scheduling or payment. Verify the result.`,
  }).then(result => { if (!result) failed(); }, failed);
}
