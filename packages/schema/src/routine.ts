// A hatchling's routines, in the owner's words: each one's job, what starts it, and the steps it takes.
// A hatchling file from before routines has one schedule and some watches; `routinesOf` reads it as one routine.
import type { Hatchling, HatchlingKind, Routine, Trigger, Watch } from "./hatchling.ts";

const DAYS: Record<string, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function scheduleText(schedule: string): string {
  if (schedule === "manual") return "When asked";
  if (schedule === "after-build") return "After each build";
  if (schedule === "hourly") return "Every hour";
  let m = /^daily (\d{2}:\d{2})$/.exec(schedule);
  if (m) return `Every day, ${m[1]}`;
  m = /^weekdays (\d{2}:\d{2})$/.exec(schedule);
  if (m) return `Weekdays, ${m[1]}`;
  m = /^weekly (\w{3}) (\d{2}:\d{2})$/.exec(schedule);
  if (m) return `Every ${DAYS[m[1]!] ?? m[1]}, ${m[2]}`;
  m = /^once (\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})$/.exec(schedule);
  if (m) return `Once, ${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[4]}`;
  return schedule;
}

/** The instructions a routine made from an old hatchling file runs with. */
export const DEFAULT_TASK: Partial<Record<HatchlingKind, string>> = {
  keeper: "Look after your module now: tidy it, study how it is used, and offer one thing that would make it better.",
  tidier: "Tidy now. Look for duplicates, inconsistent values, fields that are always empty and unused options.",
  analyst: "Study the data and how it is used, and improve one page if it clearly helps.",
  reviewer: "Review growth now.",
  researcher: "Do your research job now.",
  grounder: "Check the facts in your scope now.",
};

const DEFAULT_NAME: Partial<Record<HatchlingKind, string>> = {
  keeper: "Look after", tidier: "Tidy", analyst: "Study", reviewer: "Review growth", researcher: "Research", grounder: "Check facts",
};

/** What one run does, step by step. The cloud adds the steps that need a computer and the internet. */
export function stepsOf(h: Pick<Hatchling, "kind" | "runs">): string[] {
  const cloud = h.runs === "cloud+local";
  switch (h.kind) {
    case "keeper": return ["Tidy duplicates and stray values", "Study how the module is used", ...(cloud ? ["Research outside facts and ideas"] : []), "Offer one thing that would be better"];
    case "tidier": return ["Find duplicates and stray values", "Fix small ones", "Propose merges and removals"];
    case "analyst": return ["Study the data and its use", "Propose one better page"];
    case "reviewer": return ["Score each module and hatchling", "Suggest growth paths"];
    case "researcher": return ["Research its topic", "Bring findings with sources"];
    case "grounder": return ["Check facts against sources", "Propose corrections"];
    default: return ["Talk with you", "Plan and build the app"];
  }
}

/** The routine an old hatchling file stands for. Its id is fixed, so its last run is still known. */
export const LEGACY_ROUTINE = "r_main";

/** A hatchling's routines. The first hatchling has none until the owner adds one: it works when talked to. */
export function routinesOf(h: Hatchling): Routine[] {
  if (h.routines) return h.routines;
  if (h.kind === "first") return [];
  const when: Trigger[] = [];
  if (h.schedule === "after-build") when.push({ id: "w_build", kind: "build" });
  else if (h.schedule !== "manual") when.push({ id: "w_time", kind: "time", every: h.schedule });
  for (const w of h.watch ?? []) when.push(w);
  return [{ id: LEGACY_ROUTINE, name: DEFAULT_NAME[h.kind] ?? "Its job", do: DEFAULT_TASK[h.kind] ?? h.job, steps: stepsOf(h), when }];
}

/** The hatchling with these routines, written the new way: the old schedule and watches are folded in. */
export function withRoutines(h: Hatchling, routines: Routine[]): Hatchling {
  const { watch: _old, ...rest } = h;
  return { ...rest, schedule: "manual", routines };
}

/** Does anything start this hatchling on its own? */
export function runsOnItsOwn(h: Hatchling): boolean {
  return routinesOf(h).some((r) => !r.paused && r.when.length > 0);
}

/** The webhook trigger with this id, and the routine it starts. */
export function webhookOf(h: Hatchling, id: string): { routine: Routine; trigger: Extract<Trigger, { kind: "webhook" }> } | null {
  for (const routine of routinesOf(h)) for (const t of routine.when) if (t.kind === "webhook" && t.id === id) return { routine, trigger: t };
  return null;
}

export type AppTrigger = Extract<Trigger, { kind: "app" }>;

/** Every app event this hatchling waits for. A paused routine waits for none. */
export function appTriggersOf(h: Hatchling): AppTrigger[] {
  return routinesOf(h).flatMap((r) => (r.paused ? [] : r.when.filter((t): t is AppTrigger => t.kind === "app")));
}

/** The app trigger with this id, and the routine it starts. */
export function appTriggerOf(h: Hatchling, id: string): { routine: Routine; trigger: AppTrigger } | null {
  for (const routine of routinesOf(h)) for (const t of routine.when) if (t.kind === "app" && t.id === id) return { routine, trigger: t };
  return null;
}

/** What a run of this routine is asked to do: the job, its steps, the owner's rules, and how to play what was taught. */
export function routineTask(r: Routine): string {
  const list = (title: string, lines: string[] | undefined, mark: (i: number) => string) => (lines?.length ? `\n${title}:\n${lines.map((s, i) => `${mark(i)} ${s}`).join("\n")}` : "");
  const taught = r.lesson
    ? `\nThe owner showed you this in your browser, in ${r.lesson.steps.length} steps:\n${r.lesson.steps.map((s, i) => `${i + 1}. ${s.say}`).join("\n")}\nPlay them first: run \`egg-replay ${r.id}\`. It stops at the first step it cannot do and says which. Do that one step yourself with the browser tools, judging by what the page shows now, then run \`egg-replay ${r.id} --from <the next step>\` to carry on. Then finish the job.`
    : "";
  return `Routine "${r.name}": ${r.do}${list("Steps", r.steps, (i) => `${i + 1}.`)}${list("Always", r.dos, () => "-")}${list("Never", r.donts, () => "-")}${taught}`;
}

export function triggerText(t: Trigger | Watch, collectionName: (id: string) => string): string {
  switch (t.kind) {
    case "time": return scheduleText(t.every);
    case "records": return `${t.collections.map(collectionName).join(", ") || "Its records"} change`;
    case "webhook": return `Webhook: ${t.name}`;
    case "build": return "After each build";
    case "app": return t.name;
  }
}

/** The secret part of a webhook's address: an HMAC of "id/watch" keyed with the cloud token. Same in the app and the worker. */
export async function hookSig(token: string, hatchling: string, watch: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(token), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${hatchling}/${watch}`)));
  return Array.from(mac.slice(0, 20), (b) => b.toString(16).padStart(2, "0")).join("");
}
