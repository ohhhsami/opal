// The shared cloud counts assigned computers. A helper that leaves keeps its saved disk for Undo (E7, E8).
import { Provision } from "@egg/schema";
import { stateOf } from "./api.ts";
import type { Core, Identity } from "./core.ts";
import { fail, json, readJson } from "./http.ts";
import { heldCredentials, signedIn, thinksWith } from "./machine/sign-in.ts";
import { MOST_COMPUTERS } from "./network/computers.ts";
import type { RunLoop } from "./run/loop.ts";
import { validZone } from "./run/schedule.ts";
import { activeRun } from "./store/runs.ts";
import { getMeta, setMeta } from "./store/sql.ts";
import { whose } from "./whose.ts";

export async function provisionComputer(core: Core, request: Request, plan: () => Promise<void>): Promise<Response> {
  const body = Provision.safeParse(await readJson(request));
  if (!body.success) return fail(400, "invalid body", body.error.issues.slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`));
  const { hatchling, egg, model } = body.data;
  const agent = body.data.agent ?? null;
  const chosen = model ?? hatchling.model ?? (agent === "codex" ? "" : core.env.EGG_MODEL);
  if (hatchling.id !== core.id) return fail(400, "the helper id does not match the path");
  if (hatchling.runs !== "cloud+local") return fail(400, "this helper has no cloud half");
  const access = request.headers.get("x-egg-model-access");
  if (access !== null && (access !== "subscription" && access !== "key" || !agent)) return fail(400, "invalid model access");
  const previous = getMeta<Identity>(core.sql, "identity");
  const tz = validZone(request.headers.get("x-egg-timezone") ?? previous?.tz);
  const shared = whose(core.object).copy;
  const held = await heldCredentials(core.env, core.object);
  if (shared && !await core.hub().computerSlot(core.id, "reserve")) {
    return fail(403, `All ${MOST_COMPUTERS} cloud computers are in use`, "computer-limit");
  }
  try {
    setMeta(core.sql, "identity", { hatchling, egg, model: chosen, tz, agent, access: access ?? undefined, budget: body.data.budget === true } satisfies Identity);
    await plan();
    if (!previous) core.log("note", `Provisioned: ${hatchling.job}`);
    setMeta(core.sql, "thinksWith", thinksWith(agent, signedIn(core), held, access ?? undefined));
    return json({ ok: true, created: !previous, state: stateOf(core) });
  } catch (error) {
    if (!previous && shared) {
      setMeta(core.sql, "identity", null);
      await core.hub().computerSlot(core.id, "release");
    }
    throw error;
  }
}

export async function parkComputer(core: Core, request: Request, loop: Pick<RunLoop, "stop">): Promise<Response> {
  if (!whose(core.object).copy) return fail(404, "unknown route");
  const body = await readJson(request, 4096) as { egg?: unknown } | undefined;
  if (typeof body?.egg !== "string") return fail(400, "missing workspace");
  const identity = getMeta<Identity>(core.sql, "identity");
  if (identity && identity.egg !== body.egg) return fail(409, "Computer belongs to another workspace");
  if (identity) {
    core.sql.exec("UPDATE work_queue SET state='skipped', note='Helper left' WHERE state='queued'");
    await loop.stop("the helper left");
    if (activeRun(core.sql)) return fail(409, "Computer is finishing work");
    // The same gate covers webhooks, scheduled runs, chat, terminals and incoming digests.
    setMeta(core.sql, "identity", null);
    setMeta(core.sql, "nextRun", null);
  }
  if (!await core.machine.sleep()) return fail(503, "Computer could not be saved");
  // Safe to retry after a lost reply, including old reservations with no identity.
  await core.hub().computerSlot(core.id, "release");
  return json({ parked: true });
}
