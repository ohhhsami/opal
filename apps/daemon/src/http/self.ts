// Egg's own API, as seen from inside the daemon: the routes and where they answer. Set once the server listens,
// so Chief can call whatever the owner's buttons call (`runs/app-tool.ts`).
import type { Router } from "./router.ts";

export type OwnApi = { router: Router; base: string };

let own: OwnApi | null = null;

export function setOwnApi(router: Router, port: number): () => void {
  const mine: OwnApi = { router, base: `http://127.0.0.1:${port}` };
  own = mine;
  return () => { if (own === mine) own = null; };
}

export const ownApi = (): OwnApi | null => own;
