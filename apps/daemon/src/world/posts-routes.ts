// The owner's side of world posts (plan/49-world-posts.md): which helper writes, what it leaves out, what it posted.
// Nothing here takes words to post.
import { HttpError, type Router } from "../http/router.ts";
import { NetworkError } from "../publish/network.ts";
import type { Services } from "../services.ts";

const said = (e: Error): HttpError => (e instanceof HttpError ? e : new HttpError(e instanceof NetworkError ? e.status : 400, e.message.slice(0, 160)));

export function worldPostRoutes(r: Router, s: () => Services): void {
  r.get("/api/world-posts", () => s().worldPosts.view());
  r.post("/api/world-posts", async (c) => {
    const b = await c.body<{ helper?: unknown; dismiss?: unknown; without?: unknown }>();
    return s().worldPosts.set({ helper: b.helper, dismiss: b.dismiss, without: b.without }).catch((e: Error) => { throw said(e); });
  });
  r.delete("/api/world-posts/:id", (c) => s().worldPosts.remove(c.params.id!).catch((e: Error) => { throw said(e); }));
}
