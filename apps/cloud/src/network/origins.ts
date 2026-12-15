// The public address opens the account page (plan/34).
import { OPAL_ORIGIN } from "@egg/schema";

export function publicEntry(url: URL): Response | null {
  if (url.origin === OPAL_ORIGIN && url.pathname === "/") return Response.redirect(OPAL_ORIGIN + "/account", 302);
  return null;
}
