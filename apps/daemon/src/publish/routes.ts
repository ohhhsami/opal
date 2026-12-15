// The page's way to the network, through the daemon so the session stays here.
import { SitePatch } from "@egg/schema";
import { HttpError, type Router } from "../http/router.ts";
import type { Services } from "../services.ts";
import type { App } from "../app.ts";
import { NetworkError } from "./network.ts";
import { change, everyone, mine, publish, shelf, unpublish, versionOf, visitUrl, worldUrl } from "./publish.ts";
import { candidates } from "./sources.ts";

const page = (title: string): string => `<!doctype html><meta charset="utf-8"><title>Opal</title><style>body{margin:0;height:100vh;display:grid;place-items:center;background:white;color:oklch(0.19 0.02 285);font:400 34px/1.1 "Instrument Serif",ui-serif,Georgia,serif}</style><p>${title}</p><script>setTimeout(() => window.close(), 1200)</script>`;

export function publishRoutes(r: Router, s: () => Services, app?: App): void {
  const network = () => app?.network ?? s().network;
  const ask = <T,>(work: Promise<T>): Promise<T> => work.catch((e: Error) => { throw new HttpError(e instanceof NetworkError ? e.status : 400, e.message); });

  r.get("/api/account", () => network().state());
  r.post("/api/account/sign-in", () => ask(network().startLink()));
  r.post("/api/account/sign-out", () => { network().forget(); app?.services?.reconfigure(); return network().state(); });
  // The owner's browser comes back here from the network's sign-in page. Nothing but the link this copy started is taken.
  r.get("/api/account/linked", async (c) => {
    const html = await network().finishLink(c.query.get("code") ?? "", c.query.get("grant") ?? "").then(() => page("Linked. Back to Opal."), (e: Error) => page(e.message));
    const services = app ? app.services : s();
    services?.reconfigure();
    services?.egg.stream.emit({ type: "notice", text: network().account ? `Signed in as ${network().account!.name}` : "Not signed in" });
    // Signed in, helpers' computers on the shared cloud open: the keys go up and those that had one get it back.
    if (network().account && services) void services.cloud.sync().catch(() => undefined);
    c.res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" });
    c.res.end(html);
  });

  r.get("/api/published", () => ask(shelf(s())));
  // Whether a thing can be put online at all, so Share is only offered where it would work.
  r.get("/api/publishable", (c) => ({ ok: candidates(s().egg).some((x) => x.source === c.query.get("source")) }));
  r.post("/api/published", async (c) => {
    const b = await c.body<{ source?: string; visibility?: "public" | "private"; title?: string }>();
    if (!b.source) throw new HttpError(400, "What to publish");
    // A new version of something online keeps its address: one thing, one address.
    const title = b.title ?? candidates(s().egg).find((x) => x.source === b.source)?.title ?? "";
    return ask(mine(s()).then((online) => publish(s(), b.source!, { visibility: b.visibility === "public" ? "public" : "private", title: b.title, replaces: versionOf(online, b.source!, title) })));
  });
  r.post("/api/published/:id", async (c) => {
    const patch = SitePatch.safeParse(await c.body<unknown>());
    if (!patch.success) throw new HttpError(400, patch.error.issues[0]?.message ?? "Not understood");
    return ask(change(s(), c.params.id!, patch.data));
  });
  r.post("/api/published/:id/rollback", async c => {
    const { version } = await c.body<{ version: number }>();
    return ask(s().network.call("POST", `/sites/${c.params.id}/rollback`, { version }));
  });
  r.delete("/api/published/:id", (c) => ask(unpublish(s(), c.params.id!)));
  r.get("/api/everyone", (c) => ask(everyone(s(), (c.query.get("q") ?? "").slice(0, 120), c.query.get("cursor"))));
  r.get("/api/world/visit", async () => ({ url: await ask(worldUrl(s())) }));
  r.get("/api/everyone/:id/visit", async (c) => ({ url: await ask(visitUrl(s(), c.params.id!, c.query.get("room"))) }));
}
