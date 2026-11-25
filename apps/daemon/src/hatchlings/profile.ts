// What the owner sees of a hatchling up close: its routine (when it runs, what each run does, what wakes it),
// the work it has in progress, and whether it has a computer of its own. Also the edits the owner makes there.
import { randomBytes } from "node:crypto";
import { type Hatchling, hookSig, nextDue, type Proposal, type Run, scheduleText, serialise, stepsOf, type Watch, watchText } from "@egg/schema";
import type { Services } from "../services.ts";

export type Profile = {
  routine: { every: string; next: string | null; steps: string[]; watches: { id: string; kind: Watch["kind"]; text: string; url: string | null }[] };
  work: { running: Run | null; waiting: Proposal[]; deferred: { what: string; why: string }[] };
  computer: "yes" | "possible" | "no-cloud";
};

export async function profileOf(s: Services, h: Hatchling): Promise<Profile> {
  const def = s.egg.definition;
  const last = s.egg.db.meta(`lastrun:${h.id}`);
  const next = h.runs === "local" && last ? nextDue(h.schedule, new Date(last)) : null;
  const name = (id: string) => def.collections[id]?.name ?? id;
  const watches = await Promise.all((h.watch ?? []).map(async (w) => ({
    id: w.id, kind: w.kind, text: watchText(w, name),
    url: w.kind === "webhook" && s.cloud.connected && h.runs === "cloud+local" ? `${s.keys.cloudUrl!.replace(/\/+$/, "")}/hook/${h.id}/${w.id}/${await hookSig(s.keys.cloudToken!, h.id, w.id)}` : null,
  })));
  type Later = { what?: unknown; why?: unknown; module?: unknown };
  const deferred = Object.values(def.deferred).flatMap((v) => (Array.isArray(v) ? (v as Later[]) : [v as Later]))
    .filter((d) => typeof d?.what === "string" && (!h.module || d.module === h.module))
    .slice(0, 8).map((d) => ({ what: String(d.what), why: String(d.why ?? "") }));
  return {
    routine: { every: scheduleText(h.schedule), next: next?.toISOString() ?? null, steps: stepsOf(h), watches },
    work: { running: s.runs.running(h.id).find((r) => ["queued", "running", "checking", "waiting"].includes(r.status)) ?? null, waiting: s.proposals.list("waiting").filter((p) => p.hatchling === h.id), deferred: h.kind === "keeper" ? deferred : [] },
    computer: h.runs === "cloud+local" ? "yes" : s.cloud.connected ? "possible" : "no-cloud",
  };
}

async function save(s: Services, h: Hatchling, reason: string): Promise<Hatchling> {
  await s.egg.store.userEdit([{ path: `hatchlings/${h.id}.json`, content: serialise(h) }], reason);
  await s.egg.store.flush();
  if (h.runs === "cloud+local") await s.cloud.provision(h);
  return h;
}

/** The owner adds a watch. A webhook needs a cloud half, since this computer is not on the internet. */
export async function addWatch(s: Services, h: Hatchling, w: { kind: "records" } | { kind: "webhook"; name: string }): Promise<Hatchling> {
  if ((h.watch ?? []).length >= 8) throw new Error("At most 8 watches");
  if (w.kind === "webhook" && h.runs !== "cloud+local") throw new Error("A webhook needs its computer in the cloud");
  const id = `w_${randomBytes(5).toString("hex")}`;
  const watch: Watch = w.kind === "webhook" ? { id, kind: "webhook", name: w.name.trim().slice(0, 40) || "Webhook" } : { id, kind: "records", collections: h.scope.read.filter((r) => r.startsWith("c_") && !r.includes(".")) };
  return save(s, { ...h, watch: [...(h.watch ?? []), watch] }, `${h.name ?? h.id} watches ${watch.kind === "webhook" ? watch.name : "its records"}`);
}

export async function removeWatch(s: Services, h: Hatchling, id: string): Promise<Hatchling> {
  return save(s, { ...h, watch: (h.watch ?? []).filter((w) => w.id !== id) }, `${h.name ?? h.id} stops a watch`);
}

/** The owner gives a hatchling its own computer in the cloud: it then also browses and researches there. */
export async function giveComputer(s: Services, h: Hatchling): Promise<Hatchling> {
  if (!s.cloud.connected) throw new Error("No cloud is connected");
  if (h.kind === "first") throw new Error("The first hatchling works on this computer");
  return save(s, { ...h, runs: "cloud+local", scope: { ...h.scope, internet: h.scope.internet === false ? true : h.scope.internet } }, `${h.name ?? h.id} gets a computer`);
}
