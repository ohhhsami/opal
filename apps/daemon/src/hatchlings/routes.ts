import { HatchlingId, type ComputerUsage } from "@egg/schema";
import { cloudSaid } from "../http/answers.ts";
import { HttpError, type Router } from "../http/router.ts";
import type { Services } from "../services.ts";
import { reviewMerge } from "./grow.ts";
import { giveComputer, letGo, profileOf, removeRoutine, type RoutineInput, saveRoutine } from "./profile.ts";

async function usage(s: Services): Promise<ComputerUsage> {
  if (!s.reach.computers) throw new HttpError(409, "Sign in to the shared cloud first");
  await s.inStep.reconcile();
  return s.cloud.call<ComputerUsage>("GET", "/computers").catch((e: Error) => {
    if (e.message.startsWith("Cloud 404:")) throw new HttpError(409, "Update the shared cloud to manage computers");
    throw cloudSaid(e);
  });
}

export function helperRoutes(r: Router, s: () => Services): void {
  const hatchling = (id: string) => {
    const h = s().egg.definition.hatchlings[id];
    if (!h) throw new HttpError(404, "No such helper");
    return h;
  };
  const owner = <T,>(work: Promise<T>) => work.catch((e: Error) => { throw e instanceof HttpError ? e : new HttpError(400, e.message); });
  r.get("/api/hatchlings/:id/profile", (c) => profileOf(s(), hatchling(c.params.id!)));
  r.post("/api/hatchlings/:id/routines", async (c) => owner(saveRoutine(s(), hatchling(c.params.id!), await c.body<RoutineInput>())));
  r.delete("/api/hatchlings/:id/routines/:routine", (c) => owner(removeRoutine(s(), hatchling(c.params.id!), c.params.routine!)));
  r.delete("/api/hatchlings/:id", (c) => owner(letGo(s(), hatchling(c.params.id!))));
  r.post("/api/hatchlings/:id/computer", (c) => owner(giveComputer(s(), hatchling(c.params.id!))));
  r.get("/api/cloud/computers", () => usage(s()));
  r.post("/api/cloud/computers/merge", async c => {
    const { from, into } = await c.body<{ from: string; into: string }>();
    const sv = s(), { helpers } = await usage(sv);
    if (s() !== sv || !helpers.includes(from) || !helpers.includes(into)) throw new HttpError(409, "Choose two assigned computers");
    const a = hatchling(into), b = hatchling(from);
    if (a.runs !== "cloud+local" || b.runs !== "cloud+local") throw new HttpError(409, "Choose two cloud helpers");
    try { return reviewMerge(sv, a, b); }
    catch (e) { throw new HttpError(400, (e as Error).message.slice(0, 140)); }
  });
  // A reset may have removed the local helper and its history. Only release an unassigned computer of this copy.
  r.delete("/api/cloud/computers/:id", async c => {
    const sv = s(), id = c.params.id!;
    const { helpers } = await usage(sv);
    if (s() !== sv || !HatchlingId.safeParse(id).success || id === "h_first" || sv.egg.definition.hatchlings[id] || !helpers.includes(id))
      throw new HttpError(409, "Choose an unassigned computer");
    return sv.cloud.call("POST", `/h/${id}/park`, { egg: sv.egg.name }).catch((e: Error) => { throw cloudSaid(e); });
  });
}
