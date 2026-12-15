// The daemon's routes for logins (plan/47-logins.md), after the bearer was checked. A session comes up from the Mac
// and never goes back down: what is answered is the sites and when each was saved.
import { LoginPut, SESSION_MAX } from "@egg/schema";
import { fail, json, readJson } from "../http.ts";
import type { Place } from "../copy.ts";
import type { Match } from "../routes.ts";

const NAMES = new Set(["appAccess", "logins", "loginPut", "loginDelete"]);

export async function loginsAsked(route: Match, request: Request, { hub }: Place): Promise<Response | null> {
  if (!NAMES.has(route.name)) return null;
  if (route.name === "appAccess") return json(await hub.appAccess());
  const site = route.params.site ?? "";
  if (route.name === "logins") return json(await hub.logins());
  if (route.name === "loginDelete") return json(await hub.loginRemove(site));
  const body = LoginPut.safeParse(await readJson(request, SESSION_MAX + 4096));
  if (!body.success) return fail(400, "Not a session");
  const put = await hub.loginPut(site, body.data);
  return "error" in put ? fail(400, put.error) : json(put);
}
