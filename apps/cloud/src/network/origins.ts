// The public address opens Everyone (plan/34).
import { OPAL_ORIGIN } from "@egg/schema";

export function publicEntry(url: URL): Response | null {
  if (url.origin === OPAL_ORIGIN && url.pathname === "/") return Response.redirect(OPAL_ORIGIN + "/world", 302);
  return null;
}
