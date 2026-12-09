// The Memory page (plan/17-conversation.md, Overnight handoff): what Opal and the helpers keep, newest first,
// searched, corrected and removed by the owner.
import { stripEmoji } from "@egg/schema";
import { z } from "zod";
import { HttpError, type Router } from "../http/router.ts";
import type { Services } from "../services.ts";
import { edit, forget, list, type MemoryRow } from "./store.ts";

const Change = z.strictObject({ subject: z.string().trim().min(1).max(100).optional(), fact: z.string().trim().min(1).max(500).optional() });

export function memoryRoutes(r: Router, services: () => Services): void {
  const shown = (m: MemoryRow) => ({ ...m, who: services().talks.name(m.helper ?? "h_first") });
  r.get("/api/memories", async (c) => ({ memories: list(services().egg.db, c.query.get("q") ?? "").map(shown) }));
  r.put("/api/memories/:id", async (c) => {
    const change = Change.safeParse(await c.body());
    if (!change.success) throw new HttpError(400, "Not a memory");
    const clean = (t?: string) => t === undefined ? undefined : stripEmoji(t).trim() || undefined;
    let row: MemoryRow | undefined;
    try { row = edit(services().egg.db, Number(c.params.id), { subject: clean(change.data.subject), fact: clean(change.data.fact) }); }
    catch (e) { throw new HttpError(409, (e as Error).message); }
    if (!row) throw new HttpError(404, "No such memory");
    return { memory: shown(row) };
  });
  r.delete("/api/memories/:id", async (c) => {
    if (!forget(services().egg.db, Number(c.params.id))) throw new HttpError(404, "No such memory");
    return { ok: true };
  });
}
