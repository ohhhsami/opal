// What the owner sees of a hatchling up close: its routines (what each does, what starts it, when it next runs),
// the work it has in progress, and whether it has a computer of its own. Also the edits the owner makes there.
import { randomBytes } from "node:crypto";
import { assistantName, familyOf, type Hatchling, hookSig, isTier, type Tier, LESSON_MAX, LessonStep, type Proposal, Routine, routinesOf, type Run, serialise, type SourceTriggerState, type Trigger, triggerText, type TriggerSettings, withRoutines } from "@egg/schema";
import type { AppTriggerInput } from "../cloud/sources.ts";
import type { Services } from "../services.ts";

/** `app` is an app trigger as it is kept, and `state` where it stands at its source, when the cloud could say. */
export type TriggerView = { id: string; kind: Trigger["kind"]; text: string; url: string | null; every?: string; app?: { source: string; app: string; event: string; name: string; settings: TriggerSettings }; state?: SourceTriggerState };
export type RoutineView = { id: string; name: string; do: string; steps: string[]; dos: string[]; donts: string[]; lesson: LessonStep[] | null; paused: boolean; when: TriggerView[]; next: string | null; last: string | null };
export type Profile = {
  thinks: { family: "claude" | "openai" | null; own: Tier | null };
  routines: RoutineView[];
  work: { running: Run | null; waiting: Proposal[]; deferred: { what: string; why: string }[] };
  /** `sign-in`: the shared cloud has computers once the owner signs in to Opal (plan/50-shared-reach.md). */
  computer: "yes" | "possible" | "sign-in" | "no-cloud";
};

/** A trigger as the owner writes it: no id yet for a new one. */
export type TriggerInput = { id?: string; kind: "time"; every: string } | { id?: string; kind: "records"; collections?: string[] } | { id?: string; kind: "webhook"; name: string } | { id?: string; kind: "build" } | AppTriggerInput;
/** `dos`, `donts` and `lesson` left out keep what the routine has. An empty list, or a null lesson, takes it away. */
export type RoutineInput = { id?: string; name: string; do: string; steps?: string[]; when: TriggerInput[]; paused?: boolean; dos?: string[]; donts?: string[]; lesson?: LessonStep[] | null };

export async function profileOf(s: Services, h: Hatchling): Promise<Profile> {
  const def = s.egg.definition;
  const name = (id: string) => def.collections[id]?.name ?? id;
  const hooked = s.cloud.connected && h.runs === "cloud+local";
  const hook = async (watch: string) => {
    if (s.cloud.own) return `${await s.reach.origin()}/hook/${h.id}/${watch}/${await hookSig(s.keys.cloudToken!, h.id, watch)}`;
    return s.cloud.call<{ url: string }>("GET", `/hooks/${h.id}/${watch}`).then(r => r.url, () => null);
  };
  const states = hooked && routinesOf(h).some((r) => r.when.some((t) => t.kind === "app")) ? await s.sources.states(h) : {};
  const routines = await Promise.all(routinesOf(h).map(async (r) => {
    const when = await Promise.all(r.when.map(async (t): Promise<TriggerView> => ({
      id: t.id, kind: t.kind, text: triggerText(t, name), ...(t.kind === "time" ? { every: t.every } : {}),
      ...(t.kind === "app" ? { app: { source: t.source, app: t.app, event: t.event, name: t.name, settings: t.settings ?? {} }, ...(states[t.id] ? { state: states[t.id] } : {}) } : {}),
      url: t.kind === "webhook" && hooked ? await hook(t.id) : null,
    })));
    const lastRun = s.egg.db.get<{ started_at: string }>("SELECT started_at FROM runs WHERE hatchling = ? AND request LIKE ? ORDER BY started_at DESC LIMIT 1", h.id, `Routine "${r.name}"%`);
    return { id: r.id, name: r.name, do: r.do, steps: r.steps ?? [], dos: r.dos ?? [], donts: r.donts ?? [], lesson: r.lesson?.steps ?? null, paused: !!r.paused, when, next: s.scheduler.next(h, r)?.toISOString() ?? null, last: lastRun?.started_at ?? null };
  }));
  type Later = { what?: unknown; why?: unknown; module?: unknown };
  const deferred = Object.values(def.deferred).flatMap((v) => (Array.isArray(v) ? (v as Later[]) : [v as Later]))
    .filter((d) => typeof d?.what === "string" && (!h.module || d.module === h.module))
    .slice(0, 8).map((d) => ({ what: String(d.what), why: String(d.why ?? "") }));
  return {
    routines,
    work: { running: s.runs.running(h.id).find((r) => ["queued", "running", "checking", "waiting"].includes(r.status)) ?? null, waiting: s.proposals.list("waiting").filter((p) => p.hatchling === h.id), deferred: h.kind === "keeper" ? deferred : [] },
    computer: h.runs === "cloud+local" ? "yes" : s.cloud.connected ? "possible" : s.reach.connected ? "sign-in" : "no-cloud",
    // Which ladder its model is on, and its own tier when it has one: unset follows the work (or Opal's setting).
    thinks: { family: familyOf(s.driver.name), own: isTier(h.model) ? h.model : null },
  };
}

export async function save(s: Services, h: Hatchling, reason: string, author?: string): Promise<Hatchling> {
  await s.egg.store.userEdit([{ path: `hatchlings/${h.id}.json`, content: serialise(h) }], reason, author);
  await s.egg.store.flush();
  s.scheduler.register(h);
  if (h.runs === "cloud+local") await s.cloud.provision(h);
  return h;
}

const newId = (prefix: "r" | "w") => `${prefix}_${randomBytes(5).toString("hex")}`;

/** A routine as the owner or a hatchling wrote it, checked and given ids. Records default to what the hatchling reads. */
export function shapeRoutine(h: Hatchling, input: RoutineInput, before?: Routine): Routine {
  const reads = h.scope.read.filter((r) => r.startsWith("c_") && !r.includes("."));
  const when: Trigger[] = input.when.slice(0, 6).map((t) => {
    const id = t.id && before?.when.some((x) => x.id === t.id) ? t.id : newId("w");
    if (t.kind === "webhook") {
      if (h.runs !== "cloud+local") throw new Error("A webhook needs its computer in the cloud");
      return { id, kind: "webhook", name: t.name.trim().slice(0, 40) || "Webhook" };
    }
    if (t.kind === "app") {
      if (h.runs !== "cloud+local") throw new Error("An app event needs its computer in the cloud");
      const settings = (t.settings ?? {}) as TriggerSettings;
      return { id, kind: "app", source: t.source ?? "composio", app: t.app, event: t.event, name: (t.name ?? "").trim().slice(0, 60) || `${t.app}: ${t.event}`.slice(0, 60), ...(Object.keys(settings).length ? { settings } : {}) };
    }
    if (t.kind === "records") {
      const collections = (t.collections?.length ? t.collections : reads).filter((c) => reads.includes(c) || h.scope.read.includes("*"));
      return { id, kind: "records", collections };
    }
    if (t.kind === "time") return { id, kind: "time", every: t.every };
    return { id, kind: "build" };
  });
  const steps = input.steps?.map((x) => x.trim()).filter(Boolean).slice(0, 8);
  const lines = (given: string[] | undefined, kept: string[] | undefined) => (given ? given.map((x) => String(x).trim().slice(0, 120)).filter(Boolean).slice(0, 8) : kept);
  const dos = lines(input.dos, before?.dos);
  const donts = lines(input.donts, before?.donts);
  let lesson = before?.lesson;
  if (input.lesson === null) lesson = undefined;
  else if (input.lesson) {
    if (h.runs !== "cloud+local") throw new Error("Teaching needs its computer in the cloud");
    // The owner may reword a step or take one out. What a step does is kept as it was recorded.
    const taught = input.lesson.slice(0, LESSON_MAX).flatMap((x) => { const step = LessonStep.safeParse({ ...x, say: String(x?.say ?? "").trim().slice(0, 120) }); return step.success ? [step.data] : []; });
    lesson = taught.length ? { at: before?.lesson && JSON.stringify(before.lesson.steps) === JSON.stringify(taught) ? before.lesson.at : new Date().toISOString(), steps: taught } : undefined;
  }
  const parsed = Routine.safeParse({
    id: before?.id ?? newId("r"),
    name: input.name.trim().slice(0, 40) || "Routine",
    do: input.do.trim().slice(0, 1000),
    ...(steps?.length ? { steps } : {}),
    when,
    ...(input.paused ? { paused: true } : {}),
    ...(dos?.length ? { dos } : {}),
    ...(donts?.length ? { donts } : {}),
    ...(lesson ? { lesson } : {}),
  });
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).slice(0, 3).join("; "));
  return parsed.data;
}

/** Adds a routine, or replaces the one with the same id. */
export async function saveRoutine(s: Services, h: Hatchling, input: RoutineInput, author?: string): Promise<Hatchling> {
  const routines = routinesOf(h);
  const before = input.id ? routines.find((r) => r.id === input.id) : undefined;
  if (input.id && !before) throw new Error("No such routine");
  if (!before && routines.length >= 12) throw new Error("At most 12 routines");
  if (!input.do?.trim()) throw new Error("Say what it does");
  // An app trigger is checked with its source, which also names it (plan/41-app-events.md).
  if (input.when.some((t) => t.kind === "app")) {
    if (h.runs !== "cloud+local") throw new Error("An app event needs its computer in the cloud");
    input = { ...input, when: await Promise.all(input.when.map((t) => (t.kind === "app" ? s.sources.fit(t, before) : t))) };
  }
  const routine = shapeRoutine(h, input, before);
  const next = before ? routines.map((r) => (r.id === before.id ? routine : r)) : [...routines, routine];
  return save(s, withRoutines(h, next), `${assistantName(h)}: ${before ? "changes" : "adds"} the routine ${routine.name}`, author);
}

export async function removeRoutine(s: Services, h: Hatchling, id: string, author?: string): Promise<Hatchling> {
  const routines = routinesOf(h);
  const gone = routines.find((r) => r.id === id);
  if (!gone) throw new Error("No such routine");
  return save(s, withRoutines(h, routines.filter((r) => r.id !== id)), `${assistantName(h)}: removes the routine ${gone.name}`, author);
}

/** The owner gives a hatchling its own computer in the cloud: it then also browses and researches there. */
export async function giveComputer(s: Services, h: Hatchling): Promise<Hatchling> {
  if (!s.cloud.connected) throw new Error(s.reach.connected ? "Sign in to Opal first" : "No cloud is connected");
  if (h.kind === "first") throw new Error("Opal works on this computer");
  const next: Hatchling = { ...h, runs: "cloud+local", scope: { ...h.scope, internet: h.scope.internet === false ? true : h.scope.internet } };
  // On the shared cloud an account has so many computers: that is known before the helper changes.
  if (!s.cloud.own) await s.cloud.provision(next).catch((e: Error) => { throw new Error(/"error":"([^"]+)"/.exec(e.message)?.[1] ?? e.message); });
  return save(s, next, `${assistantName(h)} gets a computer`);
}

/**
 * The owner lets a hatchling go. Its file leaves the egg, so the change is in the history and undo brings it back.
 * Its runs here stop; its computer in the cloud is stopped and its clock paused (cloud/in-step.ts), and kept.
 */
export async function letGo(s: Services, h: Hatchling): Promise<void> {
  if (h.kind === "first") throw new Error("Opal stays");
  await s.runs.stop(h.id);
  await s.egg.store.userEdit([{ path: `hatchlings/${h.id}.json`, content: null }], `Let ${h.name ?? "a helper"} go`);
  await s.egg.store.flush();
}
