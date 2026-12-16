// Only return work from the sign-in the helper was given (E1, E8–E9).
import { sameBinding, siteLabel, type AppBinding, type CloudRun, type InboxItem } from "@egg/schema";
import type { Services } from "../services.ts";
import { checkBindings } from "./app-access.ts";

export const CHANGED = "The app connection changed. I left this request open.";
export const UNVERIFIED = "The helper couldn’t verify the app result. I left this request open.";

/** The worker stamps this only when opening a selected site failed before the agent
 * started. The inbox may arrive while cleanup is still in progress (E8, E9). */
export function siteProblemNote(s: Services, required: AppBinding[], id: string, run?: CloudRun | null): string | undefined {
  if (run?.id !== id || (run.status !== "finishing" && run.status !== "done")) return;
  const problem = run.siteProblem;
  if (!problem || !run.outcome?.startsWith(problem.reason === "incomplete" ? "stopped:" : "error:")) return;
  const binding = required.find(b => b.kind === "site" && b.id === problem.site);
  if (!binding || run.appUses?.some(b => sameBinding(b, binding))) return;
  const name = siteLabel(problem.site) ?? (problem.site.length <= 85 ? problem.site : "the website");
  switch (problem.reason) {
    case "incomplete": return `${name} sign-in wasn’t completed. I left this request open.`;
    case "renewal": return s.logins.hasProfile(binding.id, binding.at)
      ? `Opal couldn’t refresh ${name} from your Mac. Try again when Opal is running on that Mac.`
      : `Opal couldn’t refresh ${name} from your Mac. Open Apps → ${name} → Update sign-in.`;
    case "challenge": return `${name} still requires verification on the helper’s computer after refreshing the sign-in.`;
    default: return `The helper couldn’t verify the saved ${name} session. Try again.`;
  }
}

/** A run failure is a status report. Never trust a finding's title, text or key
 * as proof of the cause, and never copy its content into the receipt. */
export async function inboxSiteProblem(s: Services, item: InboxItem): Promise<string | undefined> {
  if (item.kind !== "finding" || item.key !== "k_end_" + item.run || !/^run_[a-z0-9_]+$/.test(item.run)
      || !item.appBindings?.some(b => b.kind === "site")) return;
  const run = await s.cloud.call<CloudRun>("GET", `/h/${item.hatchling}/runs/${item.run}`).catch(error => {
    if (error instanceof Error && error.message.startsWith("Cloud 404:")) return null;
    throw error;
  });
  return siteProblemNote(s, item.appBindings, item.run, run);
}

/** A website open or a successful direct call establishes the route used. It does
 * not establish that the requested content was read. The answer still needs review. */
export async function verifyDelivery(s: Services, required: AppBinding[] = [], used: AppBinding[] = []) {
  const current = await checkBindings(s, [...required, ...used]);
  if (current !== "current") return current;
  if (required.some(b => !used.some(u => sameBinding(b, u)))) return "unverified";
  return "current";
}

// An opened website can still show a sign-in page. A clear report of a failed
// lookup cannot be accepted as an answer just because the browser opened.
export function failedLookup(text: string): boolean {
  return /^(?:sorry[,!.]?\s+)?(?:i|we) (?:can(?:not|['’]t)|could(?: not|n['’]t)|was unable to|were unable to|failed to) (?:access|read|open|check|verify|retrieve|load|reach|sign in|log in)\b/i.test(text.trim());
}
