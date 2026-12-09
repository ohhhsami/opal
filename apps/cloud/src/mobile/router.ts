// `/m/<mac>/...`: a Mac's room, open to the Mac and its phones, who sign or carry a ticket. No cloud token.
// Null when the request is not for a room. plan/57-phone-app.md.
import { MOBILE_ID } from "@egg/schema/mobile";

export async function mobile(request: Request, env: Env): Promise<Response | null> {
  const m = /^\/m\/([^/]+)\//.exec(new URL(request.url).pathname);
  if (!m) return null;
  if (!MOBILE_ID.test(m[1]!)) return Response.json({ error: "Nothing here" }, { status: 404 });
  return env.MOBILE.get(env.MOBILE.idFromName(m[1]!)).fetch(request);
}
