// The public address changed, but passkeys still belong to the host that enrolled them (plan/34).
import { OPAL_ORIGIN } from "@egg/schema";

const PREVIOUS = "https://egg-cloud.samiadji-fr-0d7.workers.dev";

export function loginRp(origin: string, previous: boolean): string {
  return new URL(previous && origin === OPAL_ORIGIN ? PREVIOUS : origin).hostname;
}

// WebAuthn Related Origin Requests. Only the exact public origin can ask for the old passkeys.
export function publicEntry(url: URL): Response | null {
  if (url.origin === PREVIOUS && url.pathname === "/.well-known/webauthn") {
    return Response.json({ origins: [OPAL_ORIGIN] });
  }
  if (url.origin === OPAL_ORIGIN && url.pathname === "/") return Response.redirect(OPAL_ORIGIN + "/account", 302);
  return null;
}
