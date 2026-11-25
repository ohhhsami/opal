// The cloud worker. It checks the daemon's token and routes each request in CLOUD_ROUTES to the object that owns it.
import { getAgentByName } from "agents";
import { checkBearer, sameSecret } from "./auth.ts";
import { fail, json, readJson } from "./http.ts";
import { matchRoute } from "./routes.ts";
import { hookSig, ModelKeys } from "@egg/schema";
import { VaultName, VaultPut } from "./store/vault.ts";

export { HatchlingAgent } from "./agent.ts";
export { Hub } from "./hub.ts";
export { Outbound } from "./net/outbound.ts";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/" && request.method === "GET") return json({ egg: "cloud", ok: true });
    const route = matchRoute(request.method, url.pathname);
    if (!route) return fail(404, "unknown route");
    // A webhook carries no bearer: its address holds the signature instead.
    if (route.name === "hook") {
      if (!env.EGG_CLOUD_TOKEN) return fail(503, "EGG_CLOUD_TOKEN is not set");
      const expected = await hookSig(env.EGG_CLOUD_TOKEN, route.id!, route.params.watch ?? "");
      if (!(await sameSecret(route.params.sig ?? "", expected))) return fail(404, "unknown route");
      return (await getAgentByName(env.HATCHLING, route.id!)).fetch(request);
    }
    const auth = await checkBearer(request.headers.get("Authorization"), env.EGG_CLOUD_TOKEN);
    if (auth === "unconfigured") return fail(503, "EGG_CLOUD_TOKEN is not set");
    if (auth !== "ok") return fail(401, "unauthorized");

    const hub = env.HUB.getByName("egg");
    switch (route.name) {
      case "nudge":
        return hub.fetch(request);
      case "keysList":
        return json({ providers: await hub.modelProviders() });
      case "keysPut": {
        const body = ModelKeys.safeParse(await readJson(request, 16 * 1024));
        if (!body.success) return fail(400, "invalid keys", body.error.issues.map((i) => i.message));
        return json({ providers: await hub.putModelKeys(body.data.keys) });
      }
      case "vaultList":
        return json({ names: await hub.listSecrets() });
      case "vaultPut": {
        const name = VaultName.safeParse(route.params.name);
        const body = VaultPut.safeParse(await readJson(request, 64 * 1024));
        if (!name.success || !body.success) return fail(400, "invalid vault entry", (name.error ?? body.error)?.issues.map((i) => i.message));
        await hub.putSecret(name.data, body.data.value, body.data.hosts);
        return json({ ok: true, name: name.data, hosts: body.data.hosts });
      }
      case "vaultDelete":
        return json({ deleted: await hub.deleteSecret(route.params.name ?? "") });
      default: {
        // Everything under /h/:id belongs to that hatchling's own object.
        const agent = await getAgentByName(env.HATCHLING, route.id!);
        return agent.fetch(request);
      }
    }
  },
} satisfies ExportedHandler<Env>;
