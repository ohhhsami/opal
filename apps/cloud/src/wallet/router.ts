// The daemon's routes for the wallet (plan/44-wallet.md), after the bearer was checked. The card comes up once and
// never goes back down: what is answered is what may be shown of it.
import { WalletPut } from "@egg/schema";
import { fail, json, readJson } from "../http.ts";
import type { Match } from "../routes.ts";

export async function walletAsked(route: Match, request: Request, env: Env): Promise<Response | null> {
  if (route.name !== "wallet" && route.name !== "walletPut" && route.name !== "walletDelete") return null;
  const hub = env.HUB.getByName("egg");
  if (route.name === "wallet") return json(await hub.wallet());
  if (route.name === "walletDelete") return json(await hub.walletRemove());
  const body = WalletPut.safeParse(await readJson(request, 4 * 1024));
  if (!body.success) return fail(400, "Fill it in");
  const put = await hub.walletPut(body.data);
  return "error" in put ? fail(400, put.error) : json(put);
}
