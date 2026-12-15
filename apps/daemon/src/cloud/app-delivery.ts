// Only return work from the sign-in the helper was given (E1, E8–E9).
import { sameBinding, type AppBinding } from "@egg/schema";
import type { Services } from "../services.ts";
import { checkBindings } from "./app-access.ts";

export const CHANGED = "The app connection changed. I left this request open.";
export const UNVERIFIED = "The helper couldn’t verify the app result. I left this request open.";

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
