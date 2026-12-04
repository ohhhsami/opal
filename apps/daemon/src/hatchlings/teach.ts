// Teaching a routine: the owner shows it once in the hatchling's own browser, on its computer in the cloud, and
// the steps come back to be kept in the routine. This side starts and ends the lesson and gives each recorded step
// its plain words. Saving is the routine's own save, after the owner has looked the steps over.
import { type Hatchling, type LessonStep, lessonSteps, routinesOf } from "@egg/schema";
import { HttpError, type Router } from "../http/router.ts";
import type { Services } from "../services.ts";

function taughtHere(s: Services, h: Hatchling, routine: string): void {
  if (h.runs !== "cloud+local") throw new HttpError(400, "Give it a computer first");
  if (!s.cloud.connected) throw new HttpError(400, "No cloud is connected");
  if (!routinesOf(h).some((r) => r.id === routine)) throw new HttpError(404, "No such routine");
}

/** What the cloud says, in the owner's words. */
function said(e: Error): HttpError {
  let text = e.message;
  try { text = (JSON.parse(/\{.*\}/s.exec(e.message)?.[0] ?? "") as { error?: string }).error ?? text; } catch { /* Not the worker's own answer. */ }
  return new HttpError(409, text.slice(0, 160) || "The computer did not answer");
}

export async function startLesson(s: Services, h: Hatchling, routine: string): Promise<{ ok: true }> {
  taughtHere(s, h, routine);
  await s.cloud.call("POST", `/h/${h.id}/teach`, { op: "start" }).catch((e: Error) => { throw said(e); });
  return { ok: true };
}

export async function lessonSoFar(s: Services, h: Hatchling): Promise<{ recording: boolean; steps: LessonStep[] }> {
  const live = await s.cloud.call<{ recording: boolean; steps: unknown[] }>("GET", `/h/${h.id}/teach`).catch((e: Error) => { throw said(e); });
  return { recording: live.recording, steps: lessonSteps(live.steps) };
}

export async function endLesson(s: Services, h: Hatchling): Promise<{ steps: LessonStep[] }> {
  const done = await s.cloud.call<{ steps: unknown[] }>("POST", `/h/${h.id}/teach`, { op: "stop" }).catch((e: Error) => { throw said(e); });
  return { steps: lessonSteps(done.steps) };
}

export function teachRoutes(r: Router, services: () => Services): void {
  const find = (id: string): Hatchling => {
    const h = services().egg.definition.hatchlings[id];
    if (!h) throw new HttpError(404, "No such assistant");
    return h;
  };
  r.post("/api/hatchlings/:id/routines/:routine/teach", (c) => startLesson(services(), find(c.params.id!), c.params.routine!));
  r.get("/api/hatchlings/:id/teach", (c) => lessonSoFar(services(), find(c.params.id!)));
  r.post("/api/hatchlings/:id/teach/stop", (c) => endLesson(services(), find(c.params.id!)));
}
