// Website logins in Settings, Apps (plan/47-logins.md). The Mac opens Opal's own Chrome for the owner to sign in, and passes the
// session up once; what comes back is the sites and when each was saved, never a session.
import { appsChanged } from "./app-access.ts";
import { refreshSetups } from "../runs/setup-offer.ts";
import type { LoginsView } from "@egg/schema";
import { HttpError, type Router } from "../http/router.ts";
import type { Services } from "../services.ts";
import { said } from "./wallet.ts";

export function loginRoutes(r: Router, services: () => Services): void {
  const logins = () => services().logins;
  const view = (): Promise<LoginsView> => logins().view().catch((e: Error) => {
    if (!services().cloud.connected) return logins().view();
    throw new HttpError(409, said(e));
  });
  const act = async (fn: () => Promise<unknown>): Promise<LoginsView> => {
    if (!services().cloud.connected) throw new HttpError(409, "Sign in to Opal first");
    await fn().catch((e: Error) => { throw new HttpError(409, said(e)); });
    return view();
  };
  r.get("/api/logins", () => view());
  r.post("/api/logins/browser", async (c) => {
    const { site } = await c.body<{ site?: string }>();
    return act(() => logins().begin(String(site ?? "")));
  });
  r.post("/api/logins/browser/save", async () => {
    const s = services();
    const result = await act(() => s.logins.finish(true));
    if (s === services() && !result.failed && !result.open) await refreshSetups(s);
    return result;
  });
  r.delete("/api/logins/browser", async () => { await logins().finish(false); return view(); });
  r.delete("/api/logins/:site", (c) => act(async () => {
    const s = services();
    try { await s.cloud.call("DELETE", `/logins/${encodeURIComponent(c.params.site ?? "")}`); }
    finally { appsChanged(s); }
  }));
}
