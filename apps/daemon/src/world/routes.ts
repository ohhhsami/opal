// The world page's way to the owner's worlds (plan/36-own-worlds.md). Inside Egg the page holds only a visiting
// session, so what it makes and builds goes through here, as the signed-in owner. Only calls about worlds and figures pass.
import type { Router } from "../http/router.ts";
import { NetworkError } from "../publish/network.ts";
import type { Services } from "../services.ts";
import { npcRoutes } from "./npc.ts";
import { worldPostRoutes } from "./posts-routes.ts";

const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
const PATH = /^\/(worlds|figures)(\/[A-Za-z0-9:_~-]+)*(\?[^#]*)?$/;

export type WorldAnswer = { ok: boolean; status: number; body: unknown };
/** Whether the page may make this call. */
export const worldCall = (method: unknown, path: unknown): boolean => typeof method === "string" && METHODS.has(method) && typeof path === "string" && PATH.test(path);

export function worldRoutes(r: Router, s: () => Services): void {
  worldPostRoutes(r, s);
  npcRoutes(r, s);
  // Always answered, never thrown: the page shows what the network said.
  r.post("/api/world/call", async (c): Promise<WorldAnswer> => {
    const b = await c.body<{ method?: unknown; path?: unknown; body?: unknown }>().catch(() => ({} as { method?: unknown; path?: unknown; body?: unknown }));
    if (!worldCall(b.method, b.path)) return { ok: false, status: 400, body: { error: "Not a call about worlds or figures" } };
    try {
      return { ok: true, status: 200, body: await s().network.call<unknown>(b.method as string, b.path as string, b.body) };
    } catch (e) {
      return { ok: false, status: e instanceof NetworkError ? e.status : 502, body: { error: (e as Error).message } };
    }
  });
}
