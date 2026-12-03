// The wallet (plan/44-wallet.md). The card lives in the owner's worker. This side passes it up once and keeps
// nothing: what comes back is the brand, the last four, the limits and the payments.
import type { WalletState } from "@egg/schema";
import { HttpError, type Router } from "../http/router.ts";
import type { Services } from "../services.ts";

/** What the worker said, in the owner's words. */
function said(e: Error): string {
  let text = e.message;
  try { text = (JSON.parse(/\{.*\}/s.exec(e.message)?.[0] ?? "") as { error?: string }).error ?? text; } catch { /* Not the worker's own answer. */ }
  return text.slice(0, 160) || "The cloud did not answer";
}

export function walletRoutes(r: Router, services: () => Services): void {
  const call = <T,>(method: string, path: string, body?: unknown): Promise<T> => {
    const cloud = services().cloud;
    if (!cloud.connected) return Promise.reject(new HttpError(409, "Set up the cloud first"));
    return cloud.call<T>(method, path, body).catch((e: Error) => { throw new HttpError(409, said(e)); });
  };
  r.get("/api/wallet", () => (services().cloud.connected ? call<WalletState>("GET", "/wallet") : { cloud: false, card: null, spent: 0, payments: [] }));
  r.put("/api/wallet", async (c) => call<WalletState>("PUT", "/wallet", await c.body()));
  r.delete("/api/wallet", () => call<WalletState>("DELETE", "/wallet"));
}
