// The daemon's routes for the wallet (plan/44-wallet.md), after the bearer was checked. A card comes up once and
// never goes back down: what is answered is what may be shown of it.
import { WalletEdit, WalletPut } from "@egg/schema";
import { fail, json, readJson } from "../http.ts";
import type { Place } from "../copy.ts";
import type { Match } from "../routes.ts";

const NAMES = new Set(["wallet", "walletPut", "walletEdit", "walletDelete"]);

export async function walletAsked(route: Match, request: Request, { hub }: Place): Promise<Response | null> {
  if (!NAMES.has(route.name)) return null;
  const card = route.params.card ?? "";
  if (route.name === "wallet") return json(await hub.wallet());
  if (route.name === "walletDelete") return json(await hub.walletRemove(card));
  if (route.name === "walletEdit") {
    const body = WalletEdit.safeParse(await readJson(request, 2 * 1024));
    if (!body.success) return fail(400, "Fill it in");
    const edited = await hub.walletEdit(card, body.data);
    return "error" in edited ? fail(400, edited.error) : json(edited);
  }
  const body = WalletPut.safeParse(await readJson(request, 4 * 1024));
  if (!body.success) return fail(400, "Fill it in");
  const put = await hub.walletPut(body.data);
  return "error" in put ? fail(400, put.error) : json(put);
}
