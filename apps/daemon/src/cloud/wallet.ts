// The wallet (plan/44-wallet.md). The cards live in the owner's worker. This side passes each up once and keeps
// nothing: what comes back is each card's brand, last four, note and limits, and the payments.
import { otherCards, otherCardsError, type WalletState } from "@egg/schema";
import { HttpError, type Router } from "../http/router.ts";
import type { Services } from "../services.ts";

/** What the worker said, in the owner's words. */
export function said(e: Error): string {
  let text = e.message;
  try { text = (JSON.parse(/\{.*\}/s.exec(e.message)?.[0] ?? "") as { error?: string }).error ?? text; } catch { /* Not the worker's own answer. */ }
  return text.slice(0, 160) || "The cloud did not answer";
}

/** Why a question for the owner may not go up: it names a card that is not the wallet's. Null when it may. */
export async function cardsProblem(services: Services, text: string): Promise<string | null> {
  const { cards } = services.cloud.connected ? await services.cloud.call<WalletState>("GET", "/wallet").catch(() => ({ cards: [] })) : { cards: [] };
  const others = otherCards(text, cards);
  return others.length ? otherCardsError(others, cards) : null;
}

export function walletRoutes(r: Router, services: () => Services): void {
  const call = <T,>(method: string, path: string, body?: unknown): Promise<T> => {
    const cloud = services().cloud;
    if (!cloud.connected) return Promise.reject(new HttpError(409, "Sign in to Opal first"));
    return cloud.call<T>(method, path, body).then(state => cloud.own ? state : { ...state, shared: true }).catch((e: Error) => { throw new HttpError(409, said(e)); });
  };
  const card = (id: string | undefined): string => {
    if (!/^card_[A-Za-z0-9]{4,20}$/.test(id ?? "")) throw new HttpError(404, "No such card");
    return id!;
  };
  r.get("/api/wallet", () => (services().cloud.connected ? call<WalletState>("GET", "/wallet") : { cloud: false, cards: [], payments: [] }));
  r.post("/api/wallet", async (c) => call<WalletState>("POST", "/wallet", await c.body()));
  r.put("/api/wallet/:card", async (c) => call<WalletState>("PUT", `/wallet/${card(c.params.card)}`, await c.body()));
  r.delete("/api/wallet/:card", (c) => call<WalletState>("DELETE", `/wallet/${card(c.params.card)}`));
}
