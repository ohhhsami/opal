// The owner's yes or no, from the page. Whatever stops it is said in a few plain words: gone, already answered,
// out of time, no longer fits, or the cloud not answering. The page shows those where the owner pressed (E16).
import type { Proposal } from "@egg/schema";
import { refreshSetups } from "../runs/setup-offer.ts";
import { skipSetup, waitingSetups } from "../runs/setup-queue.ts";
import type { Services } from "../services.ts";
import { HttpError, type Router } from "./router.ts";

const GONE = "This is gone. It may have been answered elsewhere";
const ALREADY: Record<Proposal["status"], string> = { waiting: "", accepted: "Already accepted", declined: "Already declined", stale: "This no longer applies", expired: "It ran out of time" };

/** A waiting change, decided. One answered before, or that cannot go in, is an error with why. */
export async function answerProposal(s: Services, id: string, accept: boolean, comment?: string, always = false): Promise<Proposal> {
  const before = s.proposals.get(id);
  if (!before) throw new HttpError(404, GONE);
  if (before.status !== "waiting" && !s.proposals.deciding(id)) throw new HttpError(409, ALREADY[before.status]);
  const after = await s.proposals.decide(id, accept, comment, always);
  if (after.failed) throw new HttpError(422, after.failed);
  return after;
}

/** What the cloud said, in the owner's words. */
export function cloudSaid(e: Error): HttpError {
  const m = /^Cloud (\d+): (.*)$/s.exec(e.message);
  if (!m) {
    if (e.message.startsWith("No cloud")) return new HttpError(400, "Set up the cloud first");
    return new HttpError(502, /timeout|abort/i.test(`${e.name} ${e.message}`) ? "Your cloud computer did not answer. Try again" : "Cannot reach your cloud computer. Try again");
  }
  let reason = m[2]!;
  try { reason = (JSON.parse(reason) as { error?: string }).error ?? reason; } catch { /* not the worker's own answer */ }
  if (m[1] === "404") return new HttpError(404, GONE);
  if (reason === "expired") return new HttpError(409, "It ran out of time");
  if (reason === "answered") return new HttpError(409, "Already answered");
  if (Number(m[1]) >= 500) return new HttpError(502, "Your cloud computer hit a problem. Try again");
  return new HttpError(409, reason.slice(0, 120));
}

export function answerRoutes(r: Router, s: () => Services): void {
  r.get("/api/setup/requests", () => ({ setups: waitingSetups(s()) }));
  r.post("/api/setup/requests/refresh", () => refreshSetups(s()));
  r.post("/api/setup/requests/:id/retry", async c => {
    const owner = s();
    const card = waitingSetups(owner).find(p => p.id === c.params.id);
    const h = card && (card.hatchling === "h_first" ? owner.phone.half() : owner.egg.definition.hatchlings[card.hatchling]);
    if (!h || h.runs !== "cloud+local" || card?.target.kind !== "retry-computer") throw new HttpError(404, GONE);
    if (!owner.cloud.own) await owner.inStep.reconcile();
    await owner.cloud.provision(h).catch((error: Error) => { throw cloudSaid(error); });
    return { ok: true };
  });
  r.delete("/api/setup/requests/:id", c => skipSetup(s(), c.params.id!));
  r.post("/api/proposals/:id", async (c) => {
    const b = await c.body<{ accept: boolean; comment?: string; always?: boolean }>();
    return answerProposal(s(), c.params.id!, !!b.accept, b.comment, !!b.always);
  });
  // The owner answered it some other way: it goes, and nothing reaches the hatchling.
  r.post("/api/proposals/:id/answered", async (c) => {
    const p = await s().proposals.withdraw(c.params.id!);
    if (!p) throw new HttpError(404, GONE);
    return p;
  });
}

/** What a cloud computer asks, answered. The list is looked at again whatever came of it, so the page catches up. */
export async function answerCloud(s: Services, hatchling: string, approval: unknown, decision: unknown, remark?: unknown): Promise<unknown> {
  const added = typeof remark === "string" && remark.trim() ? { remark: remark.trim().slice(0, 2000) } : {};
  try { return await s.cloud.call("POST", `/h/${hatchling}/approvals/${String(approval)}`, { decision, ...added }); }
  catch (e) { throw cloudSaid(e as Error); }
  finally { await s.cloud.seeApprovals(hatchling).catch(() => undefined); }
}
