// The page's way to creatures (plan/37-creatures.md): drafts on the turntable to keep or let go, kept ones to
// open, close or remove, and a creature brought in from a file.
import { clampCreature, isCreatureRef, serialise } from "@egg/schema";
import { HttpError, type Router } from "../http/router.ts";
import type { Services } from "../services.ts";

export function creatureRoutes(r: Router, s: () => Services): void {
  const fail = <T,>(work: Promise<T>) => work.catch((e: Error) => { throw e instanceof HttpError ? e : new HttpError(400, e.message); });
  r.get("/api/creatures/drafts", () => ({ drafts: s().creatures.pending() }));
  r.post("/api/creatures/drafts/:id/keep", async (c) => {
    const preview = await c.body<{ thumbnail?: unknown; at?: string }>();
    return fail(s().creatures.keep(c.params.id!, preview).then((ref) => ({ ref })));
  });
  r.delete("/api/creatures/drafts/:id", (c) => { s().creatures.drop(c.params.id!); return { ok: true }; });
  // A file of a creature, or a copy taken: kept in Yours, and worn by a hatchling when one is named.
  r.post("/api/creatures", async (c) => {
    const b = await c.body<{ doc?: unknown; hatchling?: string; for?: string }>();
    const { doc } = clampCreature(b.doc);
    const fresh = { ...doc, id: "" };
    return fail((b.for === "me" ? s().creatures.wear(fresh) : s().creatures.give(fresh, b.hatchling || undefined)).then((ref) => ({ ref })));
  });
  r.post("/api/creatures/:id/open", async (c) => { const b = await c.body<{ open?: boolean }>(); await fail(s().creatures.setOpen(c.params.id!, b.open === true)); return { ok: true }; });
  r.delete("/api/creatures/:id", async (c) => { await fail(s().creatures.remove(c.params.id!)); return { ok: true }; });
  // Which creature a hatchling is: any reference. One made here must be kept here.
  r.post("/api/hatchlings/:id/species", async (c) => {
    const egg = s().egg;
    const h = egg.definition.hatchlings[c.params.id!];
    if (!h) throw new HttpError(404, "No such assistant");
    const species = String((await c.body()).species ?? "");
    if (species && !isCreatureRef(species)) throw new HttpError(400, "No such creature");
    if (species.startsWith("own:") && !egg.definition.creatures[species.slice(4)]) throw new HttpError(400, "No such creature");
    const { species: _was, ...rest } = h;
    await egg.store.userEdit([{ path: `hatchlings/${h.id}.json`, content: serialise(species ? { ...rest, species } : rest) }], `Make ${s().talks.name(h.id)} a ${species.startsWith("own:") ? (egg.definition.creatures[species.slice(4)]?.name || "creature of its own") : species || "creature of its own"}`);
    return { ok: true };
  });
}
